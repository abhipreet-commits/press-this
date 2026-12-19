"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findOffline, OFFLINE_EXAMPLES } from "@/lib/demo";
import { guessLang, LANG_NAMES, SPEECH_TAG, stripMarks, ui } from "@/lib/i18n";
import { fromRecipe, toResponse } from "@/lib/respond";
import { isUnsafeRequest } from "@/lib/safety";
import Link from "next/link";
import type { GuideStep, Lang, LiveEvent, PlanResponse, PublicMachine, ServiceStatus } from "@/lib/types";
import { LANGS } from "@/lib/types";
import { Brand } from "./Logo";
import * as I from "./Icons";
import { Magnifier, PanelView } from "./PanelView";

type Status = { kind: "idle" } | { kind: "loading"; text: string } | { kind: "result"; res: PlanResponse; text: string };

// Minimal typing for the Web Speech API (not in lib.dom for all browsers).
type SR = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const getSR = (): (new () => SR) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : <span key={i}>{p}</span>))}</>;
}

export default function GuestApp({ machine, aiLive, alternatives: initialAlts = [] }: { machine: PublicMachine; aiLive: boolean; alternatives?: Array<{ id: string; name: string; location?: string }> }) {
  const [service, setService] = useState<ServiceStatus>(machine.status ?? "in_service");
  const [alts, setAlts] = useState(initialAlts);
  const [statusNote, setStatusNote] = useState(machine.statusNote);
  useEffect(() => {
    const es = new EventSource(`/api/stream?machine=${machine.id}`);
    es.onmessage = (e) => {
      const ev = JSON.parse(e.data) as LiveEvent;
      if (ev.type === "status") { setService(ev.status); setAlts(ev.alternatives); setStatusNote(ev.note); }
    };
    return () => es.close();
  }, [machine.id]);
  const [forced, setForced] = useState<Lang | undefined>(undefined);
  const [detected, setDetected] = useState<Lang>("en");
  const [text, setText] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [step, setStep] = useState(0);
  const [offline, setOffline] = useState(Boolean(machine.demo && !aiLive));
  const [netDown, setNetDown] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [srOk, setSrOk] = useState(false);
  const [ttsOk, setTtsOk] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState("");
  const [reported, setReported] = useState(false);
  const [presses, setPresses] = useState(0);
  const [holdLeft, setHoldLeft] = useState<number | null>(null);
  const [panelW, setPanelW] = useState(400);
  const recRef = useRef<SR | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const lang: Lang = forced ?? (status.kind === "result" && "language" in status.res && status.res.language ? status.res.language : detected);
  const reviewed = machine.controls.length > 0 && machine.controls.every((c) => c.status === "reviewed") && !machine.quick;

  useEffect(() => {
    // Browser capabilities are read after mount (they differ from the server render).
    const raf = requestAnimationFrame(() => {
      const nl = navigator.language.toLowerCase();
      setDetected(nl.startsWith("hi") ? "hi" : nl.startsWith("es") ? "es" : "en");
      setSrOk(Boolean(getSR()) && window.isSecureContext);
      setTtsOk("speechSynthesis" in window);
      setNetDown(!navigator.onLine);
    });
    const on = () => setNetDown(false);
    const off = () => setNetDown(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setPanelW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const guide = status.kind === "result" && status.res.kind === "guide" ? status.res.guide : null;
  const total = guide?.steps.length ?? 0;
  const done = guide !== null && step >= total;
  const cur: GuideStep | null = guide && !done ? guide.steps[step] : null;

  const stopSpeech = useCallback(() => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  /** Move to a step; per-step helpers (press counter, hold timer, speech) reset. */
  const go = useCallback(
    (n: number) => {
      setStep(n);
      setPresses(0);
      setHoldLeft(null);
      stopSpeech();
    },
    [stopSpeech],
  );

  const show = useCallback((res: PlanResponse, t: string) => {
    setStatus({ kind: "result", res, text: t });
    go(0);
    setReported(false);
    setReportOpen(false);
    requestAnimationFrame(() => cardRef.current?.focus({ preventScroll: true }));
  }, [go]);

  const submit = useCallback(
    async (raw: string) => {
      const t = raw.trim();
      if (!t) return;
      const guessed = guessLang(t);
      setDetected(guessed);
      const l = forced ?? guessed;
      if (isUnsafeRequest(t)) return show({ kind: "unsafe", message: ui("unsafe", l), language: l, source: offline ? "offline" : "ai" }, t);
      if (offline) {
        const ans = findOffline(t);
        return show(ans ? toResponse(machine, ans, "offline", t, forced) : { kind: "error", message: "Offline demo mode only knows a few saved requests. Try one of the examples below, or switch offline mode off to ask anything." }, t);
      }
      setStatus({ kind: "loading", text: t });
      try {
        const r = await fetch("/api/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ machineId: machine.id, text: t, lang: forced }) });
        const res = (await r.json()) as PlanResponse;
        show(res, t);
      } catch {
        show({ kind: "error", message: "No connection. Live AI needs the internet.", retryable: true, offlineAvailable: Boolean(machine.demo && findOffline(t)) }, t);
      }
    },
    [forced, machine, offline, show],
  );

  const runRecipe = (id: string) => {
    const r = machine.recipes.find((x) => x.id === id);
    if (!r) return;
    const res = fromRecipe(machine, r, lang);
    show(res, r.title[lang] ?? r.title.en);
  };

  const applyOffline = (t: string) => {
    const ans = findOffline(t);
    if (ans) show(toResponse(machine, ans, "offline", t, forced), t);
  };

  const reset = () => {
    stopSpeech();
    setStatus({ kind: "idle" });
    go(0);
    setText("");
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const speak = (s: string) => {
    if (!("speechSynthesis" in window)) return;
    if (speaking) return stopSpeech();
    const u = new SpeechSynthesisUtterance(stripMarks(s));
    const tag = SPEECH_TAG[lang];
    u.lang = tag;
    const v = window.speechSynthesis.getVoices().find((x) => x.lang === tag) ?? window.speechSynthesis.getVoices().find((x) => x.lang.startsWith(tag.slice(0, 2)));
    if (v) u.voice = v;
    u.rate = 0.95;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  };

  const toggleMic = () => {
    const Ctor = getSR();
    if (!Ctor) return;
    if (listening) return recRef.current?.stop();
    const rec = new Ctor();
    rec.lang = SPEECH_TAG[forced ?? detected];
    rec.interimResults = true;
    rec.continuous = false;
    let finalText = "";
    rec.onresult = (e) => {
      let s = "";
      for (let i = 0; i < e.results.length; i++) {
        s += e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText = s;
      }
      setText(s);
    };
    rec.onend = () => {
      setListening(false);
      if (finalText.trim()) submit(finalText);
    };
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  // Keyboard: ← → to move through steps.
  useEffect(() => {
    if (!guide) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      if (e.key === "ArrowRight") go(Math.min(step + 1, total));
      if (e.key === "ArrowLeft") go(Math.max(step - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [guide, total, step, go]);

  // Hold timer: started by the user, never assumed.
  useEffect(() => {
    if (holdLeft === null || holdLeft <= 0) return;
    const t = setTimeout(() => setHoldLeft((h) => (h === null ? null : h - 1)), 1000);
    return () => clearTimeout(t);
  }, [holdLeft]);

  const sendReport = async () => {
    try {
      await fetch("/api/tickets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ machineId: machine.id, text: reportNote.trim() || `Guidance looked wrong at step ${guide ? step + 1 : "?"}`, context: status.kind === "result" ? status.text : undefined }) });
    } catch {
      /* best effort */
    }
    setReported(true);
    setReportOpen(false);
  };

  // The panel zooms itself below 720px; the close-up is for wide screens with tiny controls.
  const small = cur ? panelW >= 720 && cur.box.w * panelW < 64 : false;
  const highlight = cur ?? (status.kind === "result" && status.res.kind === "explain" && status.res.controlId ? toExplainStep(machine, status.res.controlId) : null);

  const examples = useMemo(() => (offline ? OFFLINE_EXAMPLES : []), [offline]);

  return (
    <div className="guest">
      <div className="wrap">
        <header className="topbar">
          <Brand />
          <label className="row" style={{ gap: 6 }}>
            <I.Globe />
            <span className="sr-only">Language</span>
            <select className="lang-select" value={forced ?? "auto"} onChange={(e) => setForced(e.target.value === "auto" ? undefined : (e.target.value as Lang))}>
              <option value="auto">Auto</option>
              {LANGS.map((l) => (
                <option key={l} value={l}>{LANG_NAMES[l]}</option>
              ))}
            </select>
          </label>
        </header>
      </div>

      <main className="wrap guest-grid">
        <div className="sticky-panel">
          <div className="machine-head">
            <div>
              <h1 className="machine-name">{machine.name}</h1>
              <div className="machine-type">{machine.type}</div>
            </div>
            {machine.quick ? (
              <span className="badge badge-ai"><I.Spark width={16} height={16} /> Unverified AI reading</span>
            ) : reviewed ? (
              <span className="badge badge-ok"><I.Shield width={16} height={16} /> Owner reviewed</span>
            ) : (
              <span className="badge badge-ai"><I.Spark width={16} height={16} /> Not fully reviewed</span>
            )}
          </div>
          <div ref={panelRef}>
            <PanelView src={machine.image.src} width={machine.image.width} height={machine.image.height} alt={`Control panel of ${machine.name}`} step={highlight} index={cur ? step : undefined} />
          </div>
          {!machine.quick && service !== "out_of_service" && (
            <Link className="btn btn-dark btn-block" style={{ marginTop: 10 }} href={`/m/${machine.id}/scan`}><I.Camera /> {ui("scan", lang)}</Link>
          )}
          {machine.quick && <div className="banner banner-ai" role="note"><I.Alert width={18} height={18} /> Unverified: check the button label before pressing.</div>}
          {machine.demo && <p className="footer-note" style={{ marginTop: 8 }}>Illustrative demo machine. Controls and settings were set up by hand.</p>}
        </div>

        <section aria-live="polite">
          {service === "out_of_service" && (
            <div className="notice notice-warn" role="alert" style={{ marginTop: 14 }}>
              <h2><I.Alert /> This machine is temporarily unavailable.</h2>
              {statusNote && <p>Owner&apos;s note: {statusNote}</p>}
              {alts.length > 0 ? (
                <>
                  <p>Try {alts[0].name}{alts[0].location ? ` in the ${alts[0].location.toLowerCase()}` : ""}.</p>
                  <div className="row">{alts.slice(0, 3).map((a) => <a key={a.id} className="btn btn-primary btn-sm" href={`/m/${a.id}`}>Use {a.name} <I.Arrow /></a>)}</div>
                </>
              ) : <p>No other machine in this group is in service right now.</p>}
            </div>
          )}
          {service === "attention" && <div className="banner banner-ai" role="status"><I.Info width={18} height={18} /> The owner is looking into a reported problem with this machine.</div>}
          {service !== "out_of_service" && (netDown || offline) && (
            <div className="banner banner-offline" role="status">
              <span>{offline ? "Offline demo mode: saved answers, not live AI." : "You're offline. Live AI needs a connection."}</span>
              {machine.demo && !offline && <button className="btn btn-sm" onClick={() => setOffline(true)}>Use offline demo</button>}
            </div>
          )}

          {service !== "out_of_service" && status.kind === "idle" && (
            <>
              <h2 className="ask-title">{ui("ask", lang)}</h2>
              <form className="ask-row" onSubmit={(e) => { e.preventDefault(); submit(text); }}>
                <label htmlFor="ask" className="sr-only">{ui("ask", lang)}</label>
                <textarea
                  id="ask" ref={inputRef} className="ask-input" rows={1} value={text} maxLength={500}
                  placeholder={listening ? ui("listening", lang) : ui("placeholder", lang)}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(text); } }}
                />
                {srOk && (
                  <button type="button" className="mic" data-on={listening} onClick={toggleMic} aria-label={listening ? ui("stop", lang) : ui("speak", lang)} aria-pressed={listening}>
                    <I.Mic width={28} height={28} />
                  </button>
                )}
              </form>
              <button className="btn btn-primary btn-block" style={{ marginTop: 10 }} disabled={!text.trim()} onClick={() => submit(text)}>
                {ui("go", lang)} <I.Arrow />
              </button>

              {machine.recipes.length > 0 && (
                <>
                  <div className="section-label"><I.Shield width={18} height={18} /> {ui("common", lang)} · {ui("ownerVerified", lang)}</div>
                  <div className="chips">
                    {machine.recipes.map((r) => (
                      <button key={r.id} className="chip" onClick={() => runRecipe(r.id)}>{r.title[lang] ?? r.title.en}</button>
                    ))}
                  </div>
                </>
              )}
              {examples.length > 0 && (
                <>
                  <div className="section-label"><I.Chat width={18} height={18} /> Saved offline requests</div>
                  <div className="chips">
                    {examples.map((x) => (
                      <button key={x} className="chip" onClick={() => { setText(x); submit(x); }}>{x}</button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          {status.kind === "loading" && (
            <div className="card loading" role="status">
              <span className="spinner" aria-hidden="true" />
              <div>
                <div style={{ fontWeight: 700 }}>{ui("thinking", lang)}</div>
                <div className="you-asked"><q>{status.text}</q></div>
              </div>
            </div>
          )}

          {service !== "out_of_service" && status.kind === "result" && (
            <div ref={cardRef} tabIndex={-1} style={{ outline: "none" }}>
              <p className="you-asked" style={{ margin: "16px 0 0" }}><q>{status.text}</q></p>
              <Result
                res={status.res} lang={lang} machine={machine} step={step} setStep={go} cur={cur} done={done} total={total}
                small={small} presses={presses} setPresses={setPresses} holdLeft={holdLeft} setHoldLeft={setHoldLeft}
                speak={ttsOk ? speak : undefined} speaking={speaking} onReset={reset} onAsk={(t) => { setText(t); submit(t); }} onOffline={() => applyOffline(status.text)}
                retry={() => submit(status.text)}
              />
              {guide && (
                <div className="step-tools">
                  <button className="btn btn-ghost btn-sm" onClick={reset}><I.Restart /> {ui("startOver", lang)}</button>
                  {!reported ? (
                    <button className="btn btn-ghost btn-sm" onClick={() => setReportOpen((o) => !o)} aria-expanded={reportOpen}><I.Flag /> {ui("report", lang)}</button>
                  ) : (
                    <span className="hint" role="status" style={{ alignSelf: "center" }}>{ui("reported", lang)}</span>
                  )}
                </div>
              )}
              {reportOpen && (
                <div className="card" style={{ padding: 14, marginTop: 8 }}>
                  <label htmlFor="rep" style={{ fontWeight: 700 }}>What was wrong? (optional)</label>
                  <textarea id="rep" className="report" value={reportNote} onChange={(e) => setReportNote(e.target.value)} maxLength={500} />
                  <button className="btn btn-dark btn-sm" onClick={sendReport}>Send to owner</button>
                </div>
              )}
              {!guide && (
                <button className="btn btn-ghost btn-sm" style={{ marginTop: 10 }} onClick={reset}><I.Restart /> {ui("startOver", lang)}</button>
              )}
            </div>
          )}

          {machine.demo && (
            <div className="demo-tools">
              <label className="switch">
                <input type="checkbox" checked={offline} onChange={(e) => { setOffline(e.target.checked); reset(); }} />
                Offline demo mode
              </label>
              <span className="hint">{aiLive ? "Live AI is on" : "Live AI is off on this server (no API key)"}</span>
              <button className="btn btn-ghost btn-sm" onClick={async () => { await fetch("/api/demo/reset", { method: "POST" }).catch(() => undefined); location.reload(); }}>
                <I.Restart /> Reset demo
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function toExplainStep(m: PublicMachine, id: string): GuideStep | null {
  const c = m.controls.find((x) => x.id === id);
  return c ? { action: "check", controlId: c.id, label: c.label, box: c.box, text: "" } : null;
}

function SourceBadge({ source, lang }: { source: string; lang: Lang }) {
  if (source === "recipe") return <span className="badge badge-ok"><I.Shield width={15} height={15} /> {ui("ownerVerified", lang)}</span>;
  if (source === "offline") return <span className="badge badge-muted"><I.Info width={15} height={15} /> {ui("offlineBadge", lang)}</span>;
  return <span className="badge badge-ai"><I.Spark width={15} height={15} /> {ui("aiChecked", lang)}</span>;
}

function Result(props: {
  res: PlanResponse; lang: Lang; machine: PublicMachine; step: number; setStep: (n: number) => void; cur: GuideStep | null; done: boolean; total: number;
  small: boolean; presses: number; setPresses: (n: number) => void; holdLeft: number | null; setHoldLeft: (n: number | null) => void;
  speak?: (s: string) => void; speaking: boolean; onReset: () => void; onAsk: (t: string) => void; onOffline: () => void; retry: () => void;
}) {
  const { res, lang, machine, step, setStep, cur, done, total } = props;

  if (res.kind === "guide") {
    const g = res.guide;
    if (done) {
      return (
        <div className="card step-card" style={{ textAlign: "center", display: "grid", justifyItems: "center", gap: 10 }}>
          <div className="done-check"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#17181a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
          <h2 className="step-text">{ui("allSet", lang)}</h2>
          <p className="summary">{ui("allSetSub", lang)}</p>
          <div className="row" style={{ justifyContent: "center", marginTop: 6 }}>
            <button className="btn btn-sm" onClick={() => setStep(total - 1)}><I.Back /> {ui("back", lang)}</button>
            <button className="btn btn-primary btn-sm" onClick={props.onReset}><I.Restart /> {ui("startOver", lang)}</button>
          </div>
        </div>
      );
    }
    if (!cur) return null;
    return (
      <div className="card step-card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="step-count">{ui("step", lang, { n: step + 1, t: total })}</span>
          {props.speak && (
            <button className="btn btn-ghost btn-sm" onClick={() => props.speak?.(cur.text)} aria-pressed={props.speaking}>
              <I.Speaker /> {props.speaking ? ui("stop", lang) : ui("readAloud", lang)}
            </button>
          )}
        </div>
        <div className="progress" aria-hidden="true">
          {g.steps.map((_, i) => <span key={i} className={i < step ? "on" : i === step ? "cur" : ""} />)}
        </div>
        <div className="step-body">
          <p className="step-text" style={{ flex: 1 }}><Rich text={cur.text} /></p>
          {props.small && <Magnifier src={machine.image.src} width={machine.image.width} height={machine.image.height} box={cur.box} />}
        </div>
        {cur.action === "repeat" && cur.count && cur.count > 1 && (
          <div>
            <div className="pips" role="group" aria-label={ui("tapCount", lang)}>
              {Array.from({ length: cur.count }, (_, i) => (
                <button key={i} className="pip" aria-pressed={i < props.presses} onClick={() => props.setPresses(i < props.presses ? i : i + 1)} aria-label={`Press ${i + 1}`}>{i + 1}</button>
              ))}
            </div>
            <div className="hint" style={{ marginTop: 6 }}>{ui("tapCount", lang)}</div>
          </div>
        )}
        {cur.action === "hold" && cur.holdSeconds && (
          <button className="btn btn-sm timer-btn" onClick={() => props.setHoldLeft(cur.holdSeconds!)} disabled={props.holdLeft !== null && props.holdLeft > 0}>
            {props.holdLeft === null ? ui("startTimer", lang, { s: cur.holdSeconds }) : props.holdLeft > 0 ? `${ui("holding", lang)} ${props.holdLeft}` : ui("release", lang)}
          </button>
        )}
        {cur.unreviewed && <div className="hint" style={{ marginTop: 10 }}><I.Alert width={16} height={16} style={{ verticalAlign: -3 }} /> This control hasn&apos;t been checked by the owner. Check the label on the machine.</div>}
        <div className="step-nav">
          <button className="btn" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}><I.Back /> {ui("back", lang)}</button>
          <button className="btn btn-primary" onClick={() => setStep(step + 1)}>
            {step === total - 1 ? ui("done", lang) : ui("next", lang)} <I.Arrow />
          </button>
        </div>
        <div className="source">
          <SourceBadge source={g.source} lang={lang} />
          {g.summary && g.source !== "recipe" && <span>{g.summary}</span>}
        </div>
      </div>
    );
  }

  const srcBadge = "source" in res ? <div className="source"><SourceBadge source={res.source} lang={lang} /></div> : null;
  switch (res.kind) {
    case "clarify":
      return (
        <div className="notice notice-info">
          <h2><I.Question /> {res.message}</h2>
          <p className="hint">Type your answer and tap the button again.</p>
          <button className="btn btn-primary btn-sm" onClick={props.onReset}>{ui("ask", lang)}</button>
          {srcBadge}
        </div>
      );
    case "explain":
      return <div className="notice notice-info"><h2><I.Info /> {res.message}</h2>{srcBadge}</div>;
    case "not_supported":
      return (
        <div className="notice notice-info">
          <h2><I.Info /> {res.message}</h2>
          {res.suggestion && <button className="btn btn-primary btn-sm" onClick={() => props.onAsk(res.suggestion!)}>{res.suggestion} <I.Arrow /></button>}
          {srcBadge}
        </div>
      );
    case "restricted":
      return (
        <div className="notice notice-warn">
          <h2><I.Lock /> {res.message}</h2>
          {res.reason && <p className="quote">Owner&apos;s note: “{res.reason}”</p>}
          {res.suggestion && <button className="btn btn-primary btn-sm" onClick={() => props.onAsk(res.suggestion!)}>{ui("yesPlease", lang)}: {res.suggestion}</button>}
          {srcBadge}
        </div>
      );
    case "unsafe":
      return <div className="notice notice-warn"><h2><I.Alert /> {res.message}</h2></div>;
    case "error":
      return (
        <div className="notice notice-info">
          <h2><I.Alert /> {res.message}</h2>
          <div className="row">
            {res.retryable && <button className="btn btn-sm" onClick={props.retry}><I.Restart /> {ui("tryAgain", lang)}</button>}
            {res.offlineAvailable && <button className="btn btn-dark btn-sm" onClick={props.onOffline}>Use offline saved answer</button>}
          </div>
        </div>
      );
  }
}
