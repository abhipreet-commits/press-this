"use client";
// Live camera guidance for a registered machine (Mode B).
// Registration: reference photo <-> camera frame via ORB + RANSAC homography
// (with ArUco marker fallback and LK optical-flow tracking) in a Web Worker.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CVClient, loadImageData, QUALITY_HINT, toImageData, type Quality } from "@/lib/cv-client";
import { applyH, fitMapper, homography4, quadOfBox, type H3, type Pt } from "@/lib/geometry";
import { guessLang, SPEECH_TAG, stripMarks, ui } from "@/lib/i18n";
import { matchLocal } from "@/lib/intent";
import { pointToControl } from "@/lib/detect-local";
import { availableTasks, compileTask, matchTask } from "@/lib/playbooks";
import { fromPlan, fromRecipe, toResponse } from "@/lib/respond";
import { isUnsafeRequest } from "@/lib/safety";
import type { Guide, Lang, LiveEvent, PlanResponse, PublicMachine, ServiceStatus } from "@/lib/types";
import * as I from "./Icons";

type Phase = "starting" | "live" | "still" | "align" | "nocamera";
type Track = "scanning" | "tracking" | "lost";
type Sheet = { s: "ask" } | { s: "busy"; text: string } | { s: "guide" } | { s: "notice"; res: PlanResponse; text: string } | { s: "report"; text: string; sent?: boolean } | { s: "tasks"; lang: Lang };

const LOST_MS = 600;

export default function Scanner({ machine, aiLive, alternatives: initialAlts, transient = false, exitHref }: { machine: PublicMachine; aiLive: boolean; alternatives: Array<{ id: string; name: string; location?: string }>; transient?: boolean; exitHref?: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cvRef = useRef<CVClient | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runRef = useRef(false);
  const lastOk = useRef(0);
  const smoothH = useRef<H3 | null>(null);
  const fpsCount = useRef(0);
  const refReady = useRef<Promise<unknown> | null>(null);

  const [phase, setPhase] = useState<Phase>("starting");
  const [track, setTrack] = useState<Track>("scanning");
  const [H, setH] = useState<H3 | null>(null);
  const [method, setMethod] = useState<string>("");
  const [fps, setFps] = useState(0);
  const [quality, setQuality] = useState<Quality | null>(null);
  const [media, setMedia] = useState({ w: 16, h: 9 });
  const [box, setBox] = useState({ w: 360, h: 640 });
  const [still, setStill] = useState<{ url: string; w: number; h: number } | null>(null);
  const [stillInfo, setStillInfo] = useState<string>("");
  const [taps, setTaps] = useState<Pt[]>([]);
  const [err, setErr] = useState<string>("");
  const [cvMs, setCvMs] = useState<{ init?: number; ref?: number; features?: number }>({});
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [devIdx, setDevIdx] = useState(0);

  const [sheet, setSheet] = useState<Sheet>({ s: "ask" });
  const [text, setText] = useState("");
  const [guide, setGuide] = useState<Guide | null>(null);
  const [step, setStep] = useState(0);
  const [lang, setLang] = useState<Lang>("en");
  const [status, setStatus] = useState<ServiceStatus>(machine.status ?? "in_service");
  const [alts, setAlts] = useState(initialAlts);
  const [statusNote, setStatusNote] = useState(machine.statusNote);

  // ---- CV worker + reference ---------------------------------------------------
  useEffect(() => {
    const cv = new CVClient();
    cvRef.current = cv;
    cv.onError = (m) => setErr(`Vision error: ${m}`);
    const p = (async () => {
      const t = await cv.init();
      const img = await loadImageData(machine.image.src, 800);
      const r = await cv.reference(img, machine.marker);
      setCvMs({ init: t.ms, ref: r.ms, features: r.features });
    })();
    refReady.current = p;
    p.catch((e) => setErr(`Couldn't load the vision engine: ${e instanceof Error ? e.message : e}`));
    return () => cv.terminate();
  }, [machine.image.src, machine.marker]);

  // ---- Container size ----------------------------------------------------------
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---- Camera ------------------------------------------------------------------
  const stopCamera = useCallback(() => {
    runRef.current = false;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  // Instant mode without a camera: the captured photo is both reference and still.
  const fallbackRef = useRef<() => void>(() => {});

  const startCamera = useCallback(async (deviceId?: string) => {
    stopCamera();
    setErr("");
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      setPhase("nocamera");
      setErr("Live camera needs HTTPS (or localhost) in this browser. You can still take a photo.");
      if (transient) fallbackRef.current();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } : { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play();
      setMedia({ w: v.videoWidth, h: v.videoHeight });
      setPhase("live");
      setTrack("scanning");
      lastOk.current = 0;
      smoothH.current = null;
      setH(null);
      const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
      setDevices(list);
      runRef.current = true;
    } catch (e) {
      setPhase("nocamera");
      if (transient) fallbackRef.current();
      setErr(e instanceof DOMException && e.name === "NotAllowedError" ? "Camera permission was declined. You can allow it in the browser settings, or take a photo instead." : "Couldn't open the camera. You can take a photo instead.");
    }
  }, [stopCamera, transient]);

  useEffect(() => {
    // Start after mount (camera APIs are browser-only); setState happens in the async callback.
    const t = setTimeout(() => startCamera(), 0);
    return () => {
      clearTimeout(t);
      stopCamera();
    };
  }, [startCamera, stopCamera]);

  // ---- Tracking loop -----------------------------------------------------------
  useEffect(() => {
    if (phase !== "live") return;
    let raf = 0, busy = false, seq = 0, alive = true;
    const canvas = document.createElement("canvas");
    const tick = async () => {
      if (!alive) return;
      const v = videoRef.current, cv = cvRef.current;
      if (runRef.current && v && cv && v.readyState >= 2 && !busy && cvMs.ref !== undefined) {
        busy = true;
        const img = toImageData(v, v.videoWidth, v.videoHeight, 640, canvas);
        const p = await cv.frame(img, seq++);
        busy = false;
        if (!alive) return;
        if (p.quality) setQuality(p.quality);
        if (p.ok && p.Hn) {
          lastOk.current = performance.now();
          fpsCount.current++;
          const prev = smoothH.current;
          let next = p.Hn;
          if (prev) {
            const [ax, ay] = applyH(prev, 0.5, 0.5), [bx, by] = applyH(p.Hn, 0.5, 0.5);
            // Light smoothing for jitter; snap on real motion so the ring never lags behind.
            if (Math.hypot(ax - bx, ay - by) < 0.04) next = p.Hn.map((x, i) => prev[i] * 0.45 + x * 0.55);
          }
          smoothH.current = next;
          setH(next);
          setMethod(p.method ?? "");
          setTrack("tracking");
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const watchdog = setInterval(() => {
      const since = performance.now() - lastOk.current;
      if (lastOk.current && since > LOST_MS) {
        setTrack("lost");
        setH(null); // never leave a stale highlight
        smoothH.current = null;
      }
      setFps(fpsCount.current * 2);
      fpsCount.current = 0;
    }, 500);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearInterval(watchdog);
    };
  }, [phase, cvMs.ref]);

  // ---- Service status (live) ---------------------------------------------------
  useEffect(() => {
    if (transient) return;
    const es = new EventSource(`/api/stream?machine=${machine.id}`);
    es.onmessage = (e) => {
      const ev = JSON.parse(e.data) as LiveEvent;
      if (ev.type === "status") {
        setStatus(ev.status);
        setAlts(ev.alternatives);
        setStatusNote(ev.note);
      }
    };
    return () => es.close();
  }, [machine.id, transient]);

  // ---- Still photo + manual alignment -------------------------------------------
  const analyseStill = useCallback(async (source: CanvasImageSource, w: number, h: number) => {
    const cv = cvRef.current;
    if (!cv) return;
    const display = toImageData(source, w, h, 1280);
    const c = document.createElement("canvas");
    c.width = display.width;
    c.height = display.height;
    c.getContext("2d")!.putImageData(display, 0, 0);
    setStill({ url: c.toDataURL("image/jpeg", 0.85), w: display.width, h: display.height });
    stopCamera();
    setErr("");
    setPhase("still");
    setStillInfo("Matching the photo to the registered machine…");
    await refReady.current?.catch(() => undefined);
    const p = await cv.still(toImageData(source, w, h, 960));
    if (p.quality) setQuality(p.quality);
    if (p.ok && p.Hn) {
      setH(p.Hn);
      setMethod(p.method ?? "");
      setStillInfo(`Matched by ${p.method === "marker" ? "tracking marker" : `${p.inliers} matching features`}.`);
    } else {
      setH(null);
      setPhase("align");
      setTaps([]);
      setStillInfo("I couldn't match this photo reliably. Tap the 4 corners of the panel to align it by hand.");
    }
  }, [stopCamera]);

  useEffect(() => {
    fallbackRef.current = () => {
      const img = new Image();
      img.src = machine.image.src;
      img.decode().then(() => analyseStill(img, img.naturalWidth, img.naturalHeight)).catch(() => undefined);
    };
  }, [analyseStill, machine.image.src]);

  const capture = () => {
    const v = videoRef.current;
    if (v && v.readyState >= 2) analyseStill(v, v.videoWidth, v.videoHeight);
  };

  const onPhoto = async (f: File) => {
    try {
      const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
      await analyseStill(bmp, bmp.width, bmp.height);
      bmp.close();
    } catch {
      setErr("Couldn't open that photo.");
    }
  };

  const mediaSize = phase === "live" ? media : still ? { w: still.w, h: still.h } : media;
  const fit: "cover" | "contain" = phase === "live" ? "cover" : "contain";
  const map = useMemo(() => fitMapper(mediaSize.w, mediaSize.h, box.w, box.h, fit), [mediaSize.w, mediaSize.h, box.w, box.h, fit]);

  const onAlignTap = (e: React.PointerEvent) => {
    if (phase !== "align") return;
    const r = boxRef.current!.getBoundingClientRect();
    const n = map.toNorm(e.clientX - r.left, e.clientY - r.top);
    const next = [...taps, n];
    setTaps(next);
    if (next.length === 4) {
      const Hm = homography4([[0, 0], [1, 0], [1, 1], [0, 1]], next);
      if (Hm) {
        setH(Hm);
        setMethod("manual");
        setPhase("still");
        setStillInfo("Aligned by hand from your 4 taps.");
      } else setTaps([]);
    }
  };

  // ---- Asking ---------------------------------------------------------------------
  const show = (res: PlanResponse, t: string) => {
    if ("language" in res && res.language) setLang(res.language);
    if (res.kind === "guide") {
      setGuide(res.guide);
      setStep(0);
      setSheet({ s: "guide" });
    } else setSheet({ s: "notice", res, text: t });
  };

  const ask = async (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    const l = guessLang(t);
    setLang(l);
    if (isUnsafeRequest(t)) return show({ kind: "unsafe", message: ui("unsafe", l), language: l, source: "recipe" }, t);
    if (transient) return askInstant(t, l);
    const local = matchLocal(machine, t);
    if (local.kind === "report") return setSheet({ s: "report", text: t });
    if (aiLive) {
      setSheet({ s: "busy", text: t });
      try {
        const r = await fetch("/api/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ machineId: machine.id, text: t }) });
        const res = (await r.json()) as PlanResponse;
        if (res.kind !== "error") return show(res, t);
      } catch {
        /* fall through to on-device matching */
      }
    }
    if (local.kind === "interp") return show(toResponse(machine, local.it, "recipe", t), t);
    setSheet({ s: "tasks", lang: l });
  };

  /** Instant mode: AI plan over detected controls if available, else point at the best-matching label. */
  const askInstant = async (t: string, l: Lang) => {
    if (aiLive) {
      setSheet({ s: "busy", text: t });
      try {
        const r = await fetch("/api/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t, transient: { name: machine.name, type: machine.type, controls: machine.controls } }) });
        const res = (await r.json()) as PlanResponse;
        if (res.kind !== "error") return show(res, t);
      } catch {
        /* fall back to on-device matching */
      }
    }
    const pb = matchTask(machine.kind, machine.controls, t);
    if (pb) return show({ kind: "guide", guide: { plan: [], source: "recipe", language: l, summary: pb.task.title[l], request: t, steps: compileTask(pb.task, machine.controls, l) } }, t);
    const c = pointToControl(machine.controls, t);
    if (!c) return show({ kind: "not_supported", message: "I couldn't match that to a label I can read. Tap a box in the photo, or try the words printed on the buttons.", language: l, source: "recipe" }, t);
    show({ kind: "guide", guide: { plan: [], source: "recipe", language: l, summary: "", request: t, steps: [{ action: "press", controlId: c.id, label: c.label, box: c.box, unreviewed: true, text: `This looks like **${c.label}**. Check the printed label before pressing.` }] } }, t);
  };

  const runRecipe = (id: string) => {
    const r = machine.recipes.find((x) => x.id === id);
    if (r) show(fromRecipe(machine, r, lang), r.title[lang] ?? r.title.en);
  };

  const confirmReading = (key: string, value: string) => {
    if (!guide) return;
    const known = { ...(guide.known ?? {}), [key]: value };
    const res = fromPlan(machine, guide.plan, guide.language, guide.source, guide.request, guide.summary, known);
    if (res.kind === "guide") setGuide(res.guide);
    else show(res, guide.request);
  };

  const speak = (s: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(stripMarks(s));
    u.lang = SPEECH_TAG[lang];
    window.speechSynthesis.speak(u);
  };

  const sendReport = async (t: string) => {
    if (sheet.s !== "report") return;
    try {
      const r = await fetch("/api/tickets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ machineId: machine.id, text: t, context: guide?.request }) });
      if (!r.ok) throw new Error((await r.json()).error);
      setSheet({ s: "report", text: t, sent: true });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't send the report.");
    }
  };

  // ---- Overlay geometry --------------------------------------------------------------
  const cur = guide && sheet.s === "guide" && step < guide.steps.length ? guide.steps[step] : null;
  const showOverlay = H && (phase !== "live" || track === "tracking") && status !== "out_of_service";
  const toScreen = (q: Pt[]) => q.map(([x, y]) => map.toScreen(x, y));
  const poly = (q: Pt[]) => q.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ");
  const curQuad = showOverlay && cur ? toScreen(quadOfBox(H!, cur.box)) : null;
  const watchQuad = showOverlay && cur?.watchBox && cur.watchBox !== cur.box ? toScreen(quadOfBox(H!, cur.watchBox)) : null;
  const target = showOverlay && cur?.targetPoint ? map.toScreen(...applyH(H!, cur.targetPoint.x, cur.targetPoint.y)) : null;
  const allQuads = showOverlay && !cur ? machine.controls.map((c) => ({ c, q: toScreen(quadOfBox(H!, c.box)) })) : [];

  const stateLabel =
    phase === "live"
      ? track === "tracking"
        ? cur ? "GUIDANCE ACTIVE" : "MACHINE MATCHED · CONTROLS LOCATED"
        : track === "lost" ? "TRACKING LOST" : "SCANNING"
      : phase === "still" ? (H ? "CAPTURED PHOTO · NOT LIVE" : "ANALYSING PHOTO") : phase === "align" ? "MANUAL ALIGNMENT" : phase === "nocamera" ? "PHOTO MODE" : "STARTING CAMERA";
  const methodLabel = method === "features" ? "feature match" : method === "flow" ? "optical flow" : method === "marker" ? "ArUco marker" : method === "manual" ? "manual" : "";

  return (
    <div className="scanner">
      <div className="scan-view" ref={boxRef} onPointerDown={onAlignTap}>
        <video ref={videoRef} className="cam" playsInline muted style={{ display: phase === "live" ? "block" : "none" }} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {still && phase !== "live" && <img className="still" src={still.url} alt="Captured photo of the machine" />}
        <svg className="scan-svg" width={box.w} height={box.h} aria-hidden="true">
          {curQuad && (
            // Dim everything except the current control (even-odd hole, no SVG mask needed).
            <path fillRule="evenodd" fill="rgba(10,10,12,0.5)" d={`M0 0H${box.w}V${box.h}H0Z M${curQuad.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join(" L")}Z`} />
          )}
          {allQuads.map(({ c, q }) => (
            <g key={c.id} className="det">
              <polygon points={poly(q)} />
              <text x={q[0][0] + 4} y={q[0][1] - 6}>{c.label}</text>
            </g>
          ))}
          {watchQuad && <polygon className="watch-q" points={poly(watchQuad)} />}
          {curQuad && (
            <g>
              <polygon className="ring-q" points={poly(curQuad)} />
              <polygon className="ring-q2" points={poly(curQuad)} />
              <circle cx={curQuad[0][0]} cy={curQuad[0][1]} r="17" className="ring-badge" />
              <text x={curQuad[0][0]} y={curQuad[0][1] + 6} className="ring-badge-t">{step + 1}</text>
              <text x={(curQuad[2][0] + curQuad[3][0]) / 2} y={Math.max(curQuad[2][1], curQuad[3][1]) + 26} className="ring-label">{cur!.label}{cur!.count ? `  ×${cur!.count}` : ""}</text>
            </g>
          )}
          {target && (
            <g>
              <circle cx={target[0]} cy={target[1]} r="14" className="target-dot" />
              <circle cx={target[0]} cy={target[1]} r="22" className="target-pulse" />
            </g>
          )}
          {phase === "align" && taps.map((t, i) => { const [x, y] = map.toScreen(t[0], t[1]); return <circle key={i} cx={x} cy={y} r="10" className="tap-dot" />; })}
          {phase === "live" && track !== "tracking" && <Brackets w={box.w} h={box.h} />}
        </svg>

        <div className="scan-top">
          <Link href={exitHref ?? `/m/${machine.id}`} className="scan-icon" aria-label="Close camera"><I.Back /></Link>
          <div className="scan-title">
            <div className="scan-name">{machine.name}</div>
            <div className={`scan-state st-${phase === "live" ? track : phase}`} role="status">
              <span className="dot" /> {stateLabel}{methodLabel && (phase !== "live" || track === "tracking") ? ` · ${methodLabel}` : ""}
            </div>
          </div>
          {phase === "live" && devices.length > 1 && (
            <button className="scan-icon" aria-label="Switch camera" onClick={() => { const i = (devIdx + 1) % devices.length; setDevIdx(i); startCamera(devices[i].deviceId); }}><I.Restart /></button>
          )}
        </div>

        {phase === "live" && track === "lost" && <div className="scan-toast">Tracking lost. Point the camera back at the panel.</div>}
        {phase === "live" && track === "scanning" && cvMs.ref !== undefined && (
          <div className="scan-toast soft">{quality?.hints[0] ? QUALITY_HINT[quality.hints[0]] : machine.marker ? "Fit the panel (and its marker) in view." : "Fit the whole panel in view."}</div>
        )}
        {phase === "align" && (
          <div className="scan-toast">Tap corner {taps.length + 1} of 4: {["top-left", "top-right", "bottom-right", "bottom-left"][taps.length]} of the panel</div>
        )}
        {status === "out_of_service" && <OutOfService note={statusNote} alts={alts} />}
      </div>

      <div className="sheet" aria-live="polite">
        {err && <p className="sheet-err" role="alert">{err}</p>}
        {stillInfo && phase !== "live" && <p className="sheet-hint">{stillInfo}</p>}

        {sheet.s === "ask" && (
          <>
            <h2 className="sheet-title">{ui("ask", lang)}</h2>
            <form className="ask-row" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
              <input className="sheet-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. make the room cooler · jaldi kapde dhone hain" aria-label={ui("ask", lang)} maxLength={300} />
              <button className="btn btn-primary btn-sm" disabled={!text.trim()}><I.Arrow /></button>
            </form>
            <div className="chips sheet-chips">
              {machine.recipes.map((r) => <button key={r.id} className="chip chip-dark" onClick={() => runRecipe(r.id)}><I.Shield width={16} height={16} /> {r.title[lang] ?? r.title.en}</button>)}
              {transient && availableTasks(machine.kind, machine.controls).map((tk) => <button key={tk.id} className="chip chip-dark" onClick={() => show({ kind: "guide", guide: { plan: [], source: "recipe", language: lang, summary: tk.title[lang], request: tk.title[lang], steps: compileTask(tk, machine.controls, lang) } }, tk.title[lang])}>{tk.title[lang]}</button>)}
            </div>
            {transient && <p className="sheet-hint">Unverified: suggestions come from Press This&apos;s built-in knowledge of this kind of appliance and the labels it read. Check each label before pressing.</p>}
          </>
        )}

        {sheet.s === "busy" && <div className="row"><span className="spinner" /> <span>{ui("thinking", lang)}</span></div>}

        {sheet.s === "tasks" && (
          <>
            <p className="sheet-title" style={{ fontSize: 20 }}>{ui("pickTask", sheet.lang)}</p>
            <div className="chips sheet-chips">{machine.recipes.map((r) => <button key={r.id} className="chip chip-dark" onClick={() => runRecipe(r.id)}>{r.title[sheet.lang] ?? r.title.en}</button>)}</div>
            <button className="btn btn-ghost btn-sm dark-ghost" onClick={() => setSheet({ s: "ask" })}><I.Back /> {ui("back", lang)}</button>
          </>
        )}

        {sheet.s === "notice" && (
          <NoticeDark res={sheet.res} lang={lang} onAsk={ask} onBack={() => setSheet({ s: "ask" })} onReport={() => setSheet({ s: "report", text: sheet.text })} />
        )}

        {sheet.s === "guide" && guide && step < guide.steps.length && cur && (
          <>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="step-count light">{ui("step", lang, { n: step + 1, t: guide.steps.length })} · {transient ? "Unverified" : guide.source === "ai" ? "AI plan, checked" : "Owner-verified"}</span>
              <button className="btn btn-ghost btn-sm dark-ghost" onClick={() => speak(cur.text)}><I.Speaker /> {ui("readAloud", lang)}</button>
            </div>
            <p className="sheet-step"><Rich text={cur.text} /></p>
            {cur.until && cur.stateKey && cur.stateOptions && (
              <label className="known">
                <span>{ui("nowShows", lang)}</span>
                <select className="lang-select" defaultValue="" onChange={(e) => e.target.value && confirmReading(cur.stateKey!, e.target.value)}>
                  <option value="">—</option>
                  {cur.stateOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
                <span className="sheet-hint" style={{ margin: 0 }}>{ui("nowShowsHint", lang)}</span>
              </label>
            )}
            {phase === "live" && track !== "tracking" && <p className="sheet-hint">The ring appears when the panel is in view.</p>}
            <div className="step-nav">
              <button className="btn" onClick={() => (step === 0 ? setSheet({ s: "ask" }) : setStep(step - 1))}><I.Back /> {ui("back", lang)}</button>
              <button className="btn btn-primary" onClick={() => setStep(step + 1)}>{step === guide.steps.length - 1 ? ui("done", lang) : ui("next", lang)} <I.Arrow /></button>
            </div>
          </>
        )}

        {sheet.s === "guide" && guide && step >= guide.steps.length && (
          <div style={{ textAlign: "center", display: "grid", gap: 8, justifyItems: "center" }}>
            <div className="done-check"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#17181a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
            <h2 className="sheet-title">{ui("allSet", lang)}</h2>
            <p className="sheet-hint">That was the last step. Press This can&apos;t see whether the machine started, so check its display.</p>
            <div className="row" style={{ justifyContent: "center" }}>
              <button className="btn btn-sm" onClick={() => { setGuide(null); setSheet({ s: "ask" }); }}><I.Restart /> {ui("startOver", lang)}</button>
              <button className="btn btn-sm" onClick={() => setSheet({ s: "report", text: "" })}><I.Flag /> Report a problem</button>
            </div>
          </div>
        )}

        {sheet.s === "report" && (
          sheet.sent ? (
            <div>
              <h2 className="sheet-title"><I.Check /> Sent to the owner</h2>
              <p className="sheet-hint">Your report is on the owner&apos;s dashboard. You&apos;ll see here if they take the machine out of service.</p>
              <button className="btn btn-sm" onClick={() => setSheet({ s: "ask" })}>{ui("back", lang)}</button>
            </div>
          ) : (
            <ReportForm initial={sheet.text} onSend={sendReport} onCancel={() => setSheet({ s: guide ? "guide" : "ask" })} lang={lang} />
          )
        )}

        <div className="sheet-tools">
          {phase === "live" ? (
            <button className="btn btn-sm dark-ghost btn-ghost" onClick={capture}><I.Camera /> Use a still photo</button>
          ) : (
            <button className="btn btn-sm dark-ghost btn-ghost" onClick={() => { setStill(null); setStillInfo(""); startCamera(); }}><I.Camera /> Back to live camera</button>
          )}
          <label className="btn btn-sm dark-ghost btn-ghost">
            Upload photo
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); }} />
          </label>
          {!transient && (sheet.s === "guide" || sheet.s === "ask") && <button className="btn btn-sm dark-ghost btn-ghost" onClick={() => setSheet({ s: "report", text: "" })}><I.Flag /> Report</button>}
        </div>
        <p className="sheet-meta">
          Vision runs on this phone; camera frames are not uploaded.
          {phase === "live" && track === "tracking" ? ` Tracking ~${fps} fps.` : ""}
          {cvMs.features ? ` Reference: ${cvMs.features} features.` : ""}
        </p>
      </div>
    </div>
  );
}

function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : <span key={i}>{p}</span>))}</>;
}

function Brackets({ w, h }: { w: number; h: number }) {
  const m = Math.min(w, h) * 0.12, L = 34, x0 = m, y0 = h * 0.18, x1 = w - m, y1 = h * 0.7;
  const d = `M${x0} ${y0 + L}V${y0}H${x0 + L} M${x1 - L} ${y0}H${x1}V${y0 + L} M${x1} ${y1 - L}V${y1}H${x1 - L} M${x0 + L} ${y1}H${x0}V${y1 - L}`;
  return <path d={d} className="brackets" />;
}

function OutOfService({ note, alts }: { note?: string; alts: Array<{ id: string; name: string; location?: string }> }) {
  return (
    <div className="oos" role="alert">
      <I.Alert width={34} height={34} />
      <h2>This machine is temporarily unavailable.</h2>
      {note && <p>Owner&apos;s note: {note}</p>}
      {alts.length > 0 ? (
        <>
          <p>Try {alts[0].name}{alts[0].location ? ` in the ${alts[0].location.toLowerCase()}` : ""}.</p>
          <div className="row" style={{ justifyContent: "center" }}>
            {alts.slice(0, 3).map((a) => <a key={a.id} className="btn btn-primary btn-sm" href={`/m/${a.id}/scan`}>Use {a.name} <I.Arrow /></a>)}
          </div>
        </>
      ) : (
        <p>No other machine in this group is in service right now.</p>
      )}
    </div>
  );
}

function ReportForm({ initial, onSend, onCancel, lang }: { initial: string; onSend: (t: string) => void; onCancel: () => void; lang: Lang }) {
  const [t, setT] = useState(initial);
  return (
    <div>
      <h2 className="sheet-title">{initial ? ui("reportPrompt", lang) : "What's wrong with the machine?"}</h2>
      <textarea className="sheet-input" style={{ minHeight: 84, width: "100%" }} value={t} onChange={(e) => setT(e.target.value)} placeholder="e.g. It's making a loud banging noise" maxLength={600} aria-label="Describe the problem" />
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn btn-primary btn-sm" disabled={!t.trim()} onClick={() => onSend(t)}>Send to owner</button>
        <button className="btn btn-ghost btn-sm dark-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function NoticeDark({ res, lang, onAsk, onBack, onReport }: { res: PlanResponse; lang: Lang; onAsk: (t: string) => void; onBack: () => void; onReport: () => void }) {
  const icon = res.kind === "restricted" ? <I.Lock /> : res.kind === "unsafe" || res.kind === "error" ? <I.Alert /> : res.kind === "clarify" ? <I.Question /> : <I.Info />;
  return (
    <div>
      <h2 className="sheet-title" style={{ display: "flex", gap: 10 }}>{icon} <span>{"message" in res ? res.message : ""}</span></h2>
      {res.kind === "restricted" && res.reason && <p className="sheet-hint">Owner&apos;s note: “{res.reason}”</p>}
      <div className="row" style={{ marginTop: 8 }}>
        {"suggestion" in res && res.suggestion && <button className="btn btn-primary btn-sm" onClick={() => onAsk(res.suggestion!)}>{res.suggestion}</button>}
        <button className="btn btn-sm" onClick={onBack}><I.Back /> {ui("back", lang)}</button>
        {res.kind === "unsafe" && <button className="btn btn-sm" onClick={onReport}><I.Flag /> Tell the owner</button>}
      </div>
    </div>
  );
}
