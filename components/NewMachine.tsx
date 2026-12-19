"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { prepareFile, prepareUrl, type Prepared } from "@/lib/image-client";
import { CVClient, loadImageData } from "@/lib/cv-client";

/** Finds an ArUco marker in the reference photo: tracking calibration for free. */
async function calibrateMarker(url: string) {
  const cv = new CVClient();
  try {
    await cv.init();
    const a = await cv.analyze(await loadImageData(url, 1280));
    return a.markers[0] ?? null;
  } catch {
    return null;
  } finally {
    cv.terminate();
  }
}
import type { Control } from "@/lib/types";
import Editor, { type EditorConfig } from "./Editor";
import * as I from "./Icons";

type Stage =
  | { s: "photo"; error?: string }
  | { s: "reading"; img: Prepared; msg: string }
  | { s: "edit"; img: Prepared; cfg: EditorConfig; note?: string }
  | { s: "saved"; id: string; token: string };

export default function NewMachine({ aiLive }: { aiLive: boolean }) {
  const [stage, setStage] = useState<Stage>({ s: "photo" });
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);

  const start = async (getImg: () => Promise<Prepared>) => {
    let img: Prepared;
    try {
      img = await getImg();
    } catch (e) {
      return setStage({ s: "photo", error: e instanceof Error ? e.message : "Couldn't open that photo." });
    }
    const marker = await calibrateMarker(img.dataUrl);
    const empty: EditorConfig = { name: "", type: "", controls: [], restrictions: [], notes: "", recipes: [], marker };
    if (!aiLive) return setStage({ s: "edit", img, cfg: { ...empty, name: "My machine" }, note: "Live AI is off on this server, so add the controls by hand." });
    setStage({ s: "reading", img, msg: "Reading the control panel…" });
    try {
      const r = await fetch("/api/detect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: img.dataUrl }) });
      const d = await r.json();
      if (!r.ok) return setStage({ s: "edit", img, cfg: { ...empty, name: "My machine" }, note: d.error ?? "AI detection failed. Add the controls by hand." });
      if (d.risk === "hazardous") return setStage({ s: "photo", error: "This looks like a gas, medical or electrical machine. Press This doesn't give guidance for those." });
      setStage({
        s: "edit", img,
        cfg: { ...empty, name: d.name, type: d.type, controls: d.controls as Control[] },
        note: `AI found ${d.controls.length} controls. Check each box: AI can misplace small buttons.`,
      });
    } catch {
      setStage({ s: "edit", img, cfg: { ...empty, name: "My machine" }, note: "Couldn't reach the AI. Add the controls by hand, or try again later." });
    }
  };

  const save = async (cfg: EditorConfig) => {
    if (stage.s !== "edit") return;
    setSaving(true);
    setSaveErr(undefined);
    try {
      const r = await fetch("/api/machines", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: stage.img.dataUrl, config: cfg }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Save failed");
      setStage({ s: "saved", id: d.id, token: d.editToken });
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  if (stage.s === "photo") {
    return (
      <div className="narrow" style={{ marginInline: 0 }}>
        <div className="eyebrow">Owner setup · about 5 minutes</div>
        <h1>Photograph the control panel</h1>
        <p className="lead">Stand straight in front of it, fill the frame, avoid glare. The AI marks every button; you check them.</p>
        <label className="drop">
          <I.Camera width={44} height={44} />
          <strong style={{ fontSize: 22 }}>Take or choose a photo</strong>
          <span className="hint">JPEG or PNG. We resize it on your device before upload.</span>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) start(() => prepareFile(f)); }} />
        </label>
        {stage.error && <p className="err" role="alert" style={{ marginTop: 12 }}>{stage.error}</p>}
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn btn-sm" onClick={() => start(() => prepareUrl("/demo/washer.svg", 1600, 720))}>Use the sample washer photo</button>
          {!aiLive && <span className="hint">Live AI is off (no API key): you&apos;ll mark controls by hand.</span>}
        </div>
      </div>
    );
  }

  if (stage.s === "reading") {
    return (
      <div>
        <h1>Reading the control panel…</h1>
        <div className="panel" style={{ aspectRatio: `${stage.img.width} / ${stage.img.height}`, maxWidth: 760 }}>
          <div className="panel-inner">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={stage.img.dataUrl} alt="Your panel photo" />
          </div>
        </div>
        <div className="card loading" role="status" style={{ maxWidth: 760 }}>
          <span className="spinner" aria-hidden="true" />
          <div><strong>{stage.msg}</strong><div className="hint">The AI is finding buttons, dials and displays. This can take 20–60 seconds.</div></div>
        </div>
      </div>
    );
  }

  if (stage.s === "edit") {
    return (
      <div>
        <div className="eyebrow">Step 2 of 3 · Check what the AI found</div>
        <h1>Correct the boxes</h1>
        {stage.note && <p className="lead">{stage.note}</p>}
        <Editor image={{ src: stage.img.dataUrl, width: stage.img.width, height: stage.img.height }} initial={stage.cfg} saving={saving} error={saveErr} onSave={save} saveLabel="Save & make QR sticker" />
      </div>
    );
  }

  return <Saved id={stage.id} token={stage.token} />;
}

export function Saved({ id, token }: { id: string; token: string }) {
  const [copied, setCopied] = useState(false);
  const edit = typeof window !== "undefined" ? `${location.origin}/edit/${id}?k=${token}` : "";
  return (
    <div className="narrow" style={{ marginInline: 0 }}>
      <div className="done-check" style={{ marginTop: 16 }}><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#17181a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
      <h1>Your machine is live.</h1>
      <p className="lead">Print the sticker and put it next to the controls.</p>
      <div className="row">
        <Link className="btn btn-primary" href={`/s/${id}`}><I.Qr /> Print QR sticker</Link>
        <Link className="btn" href={`/m/${id}`}>Preview as a guest <I.Arrow /></Link>
      </div>
      <div className="notice notice-warn" style={{ marginTop: 20 }}>
        <h2><I.Lock /> Save your private edit link</h2>
        <p>Anyone with this link can change the machine. It is shown only once.</p>
        <input className="input" readOnly value={edit} onFocus={(e) => e.target.select()} aria-label="Private edit link" />
        <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => { navigator.clipboard?.writeText(edit); setCopied(true); }}>{copied ? "Copied" : "Copy link"}</button>
      </div>
    </div>
  );
}
