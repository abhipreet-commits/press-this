"use client";
// Mode A: no QR code. Capture any low-risk appliance, detect controls on the
// device (contours + OCR), optionally ground an AI reading, then guide — with
// live tracking that uses the captured frame as its reference.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CVClient, QUALITY_HINT, toImageData, type Quality } from "@/lib/cv-client";
import { controlsFromShapes, labelsAsWords, recogniseCategory, type IdentityStatus } from "@/lib/detect-local";
import { ocrCrops } from "@/lib/ocr-client";
import { iouBox } from "@/lib/match-ai";
import type { Control, PublicMachine } from "@/lib/types";
import * as I from "./Icons";
import Scanner from "./Scanner";

type Stage =
  | { s: "camera" }
  | { s: "working"; msg: string }
  | { s: "review" }
  | { s: "guide"; machine: PublicMachine };

interface Shot { url: string; w: number; h: number }

export default function InstantScan({ aiLive }: { aiLive: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cvRef = useRef<CVClient | null>(null);
  const [stage, setStage] = useState<Stage>({ s: "camera" });
  const [camOk, setCamOk] = useState<boolean | null>(null);
  const [shot, setShot] = useState<Shot | null>(null);
  const [controls, setControls] = useState<Control[]>([]);
  const [quality, setQuality] = useState<Quality | null>(null);
  const [identity, setIdentity] = useState<{ kind: string; label: string; status: IdentityStatus; evidence: string[] } | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [timing, setTiming] = useState<string>("");

  useEffect(() => {
    const cv = new CVClient();
    cvRef.current = cv;
    cv.init().catch(() => setErr("Couldn't load the vision engine."));
    return () => cv.terminate();
  }, []);

  const stop = () => streamRef.current?.getTracks().forEach((t) => t.stop());
  useEffect(() => {
    if (stage.s !== "camera") return;
    let cancelled = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) return setCamOk(false);
      try {
        const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (cancelled) return st.getTracks().forEach((t) => t.stop());
        streamRef.current = st;
        videoRef.current!.srcObject = st;
        await videoRef.current!.play();
        setCamOk(true);
      } catch {
        setCamOk(false);
      }
    })();
    return () => {
      cancelled = true;
      stop();
    };
  }, [stage.s]);

  const analyse = useCallback(async (src: CanvasImageSource, w: number, h: number) => {
    const cv = cvRef.current!;
    const t0 = performance.now();
    stop();
    const img = toImageData(src, w, h, 1280);
    const c = document.createElement("canvas");
    c.width = img.width; // full-size copy kept for display
    c.height = img.height;
    c.getContext("2d")!.putImageData(img, 0, 0);
    const url = c.toDataURL("image/jpeg", 0.88);
    setShot({ url, w: img.width, h: img.height });
    setErr("");
    setStage({ s: "working", msg: "Checking image quality and finding controls…" });
    const a = await cv.analyze(toImageData(src, w, h, 960));
    setQuality(a.quality);
    const t1 = performance.now();
    setStage({ s: "working", msg: "Reading labels…" });
    let labels: Array<{ text: string; conf: number }> = [];
    const n: string[] = [];
    try {
      labels = await ocrCrops(a.crops, (i) => setStage({ s: "working", msg: `Reading labels… ${i + 1}/${a.crops.length}` }));
    } catch {
      n.push("Label reading (OCR) needs a one-time download of its English model; controls are shown without names.");
    }
    const t2 = performance.now();
    let found = controlsFromShapes(a.buttons, labels);
    const cat = recogniseCategory(labelsAsWords(labels));
    setIdentity(cat);
    if (aiLive && cat.status !== "unknown") {
      setStage({ s: "working", msg: "Checking with AI…" });
      try {
        const r = await fetch("/api/detect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: url }) });
        const d = await r.json();
        if (r.ok) {
          if (d.risk === "hazardous") {
            setStage({ s: "camera" });
            return setErr("This looks like a gas, medical or electrical machine. For safety, Press This doesn't give guidance for those.");
          }
          // Ground AI labels on CV shapes: an AI box is only used where a real shape agrees.
          const aiCtl = d.controls as Control[];
          found = found.map((f) => {
            const best = aiCtl.map((x) => ({ x, o: iouBox(x.box, f.box) })).sort((p, q) => q.o - p.o)[0];
            return best && best.o > 0.3 ? { ...f, label: best.x.label, function: best.x.function, kind: best.x.kind } : f;
          });
          n.push(`AI labels were kept only where they overlap a detected shape (${found.filter((f) => f.function).length} of ${aiCtl.length}).`);
        }
      } catch {
        n.push("AI check failed; showing on-device detection only.");
      }
    }
    setNotes(n);
    setControls(found);
    setTiming(`shapes ${Math.round(t1 - t0)} ms · labels ${Math.round(t2 - t1)} ms`);
    setStage({ s: "review" });
  }, [aiLive]);

  const capture = () => {
    const v = videoRef.current;
    if (v && v.readyState >= 2) analyse(v, v.videoWidth, v.videoHeight);
  };
  const onFile = async (f: File) => {
    try {
      const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
      await analyse(bmp, bmp.width, bmp.height);
    } catch {
      setErr("Couldn't open that photo.");
    }
  };

  const startGuide = () => {
    if (!shot) return;
    const m: PublicMachine = {
      id: "instant", kind: identity?.status === "category_only" ? (identity.kind as PublicMachine["kind"]) : undefined, name: identity?.status === "category_only" ? identity.label : "Unknown equipment", type: "Instant scan · unverified",
      image: { src: shot.url, width: shot.w, height: shot.h }, controls, restrictions: [], notes: "", recipes: [], version: 1,
      status: "in_service", quick: true, createdAt: "", updatedAt: "",
    };
    setStage({ s: "guide", machine: m });
  };

  if (stage.s === "guide") return <Scanner machine={stage.machine} aiLive={aiLive} alternatives={[]} transient exitHref="/scan" />;

  const selected = controls.find((c) => c.id === sel);
  return (
    <div className="scanner">
      <div className="scan-view">
        {stage.s === "camera" && <video ref={videoRef} className="cam" playsInline muted />}
        {stage.s !== "camera" && shot && (
          <div className="instant-shot" style={{ aspectRatio: `${shot.w} / ${shot.h}`, width: `min(100cqw, calc(100cqh * ${(shot.w / shot.h).toFixed(4)}))` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shot.url} alt="Captured equipment" />
            {stage.s === "review" && controls.map((c) => (
              <button key={c.id} className={`ibox${c.id === sel ? " sel" : ""}${c.kind === "display" ? " disp" : ""}`} style={{ left: `${c.box.x * 100}%`, top: `${c.box.y * 100}%`, width: `${c.box.w * 100}%`, height: `${c.box.h * 100}%` }} onClick={() => setSel(c.id)} aria-label={c.label}>
                <span>{c.label}</span>
              </button>
            ))}
          </div>
        )}
        <div className="scan-top">
          <Link href="/" className="scan-icon" aria-label="Close"><I.Back /></Link>
          <div className="scan-title">
            <div className="scan-name">Instant scan</div>
            <div className="scan-state st-scanning"><span className="dot" /> {stage.s === "camera" ? "POINT AT THE CONTROLS" : stage.s === "working" ? "ANALYSING PHOTO" : `CONTROLS DETECTED · ${controls.length}`}</div>
          </div>
        </div>
        {stage.s === "camera" && camOk === false && (
          <div className="oos" style={{ background: "#111214" }}>
            <I.Camera width={40} height={40} />
            <h2>Take or upload a photo</h2>
            <p>Live camera needs HTTPS in this browser, or permission was declined.</p>
          </div>
        )}
      </div>

      <div className="sheet">
        {err && <p className="sheet-err" role="alert">{err}</p>}
        {stage.s === "camera" && (
          <>
            <h2 className="sheet-title">Point at any appliance&apos;s controls</h2>
            <p className="sheet-hint">Works best on AC remotes and washing machines. Analysis runs on this phone; with live AI on, the photo is also sent to the AI provider.</p>
            <div className="row">
              {camOk && <button className="btn btn-primary" onClick={capture}><I.Camera /> Capture</button>}
              <label className="btn">
                Upload photo
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }} />
              </label>
            </div>
          </>
        )}
        {stage.s === "working" && <div className="row"><span className="spinner" /> <strong>{stage.msg}</strong></div>}
        {stage.s === "review" && (
          <>
            <div className="row" style={{ gap: 8 }}>
              <span className={`badge ${identity?.status === "category_only" ? "badge-ai" : "badge-muted"}`}>{identity?.label ?? "Unknown equipment"}</span>
              <span className="badge badge-muted">Not a registered machine · unverified</span>
            </div>
            {identity?.evidence.length ? <p className="sheet-hint">Evidence: printed words {identity.evidence.join(", ")}. Make and model are not identified.</p> : <p className="sheet-hint">No category evidence in the printed text.</p>}
            {quality?.hints.map((h) => <p key={h} className="sheet-err">{QUALITY_HINT[h]}</p>)}
            {notes.map((n) => <p key={n} className="sheet-hint">{n}</p>)}
            {selected ? (
              <div className="row" style={{ marginTop: 8 }}>
                <input className="sheet-input" value={selected.label} onChange={(e) => setControls(controls.map((c) => (c.id === sel ? { ...c, label: e.target.value } : c)))} aria-label="Control name" />
                <button className="btn btn-sm" onClick={() => { setControls(controls.filter((c) => c.id !== sel)); setSel(null); }}>Remove</button>
              </div>
            ) : (
              <p className="sheet-hint">{controls.length ? "Tap a box to rename or remove it." : "No controls found. Try a closer, straighter photo."}</p>
            )}
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn btn-primary" disabled={!controls.length} onClick={startGuide}>Ask what to press <I.Arrow /></button>
              <button className="btn btn-ghost dark-ghost" onClick={() => { setShot(null); setControls([]); setStage({ s: "camera" }); }}>Retake</button>
            </div>
            <p className="sheet-meta">On-device: {timing}.</p>
          </>
        )}
      </div>
    </div>
  );
}
