"use client";
// Quick mode: photograph any low-risk appliance and ask. AI-only, clearly unverified.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { prepareFile } from "@/lib/image-client";
import * as I from "./Icons";

export default function QuickMode({ aiLive }: { aiLive: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string>();

  const go = async (f: File) => {
    setErr(undefined);
    try {
      setBusy("Preparing your photo…");
      const img = await prepareFile(f);
      setBusy("Reading the control panel…");
      const r = await fetch("/api/detect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: img.dataUrl }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Couldn't read that photo.");
      if (d.risk === "hazardous") throw new Error("This looks like a gas, medical or electrical machine. For safety, Quick mode doesn't give guidance for those. Please ask the owner or a professional.");
      if (!d.controls.length) throw new Error("I couldn't find any controls. Try a straighter, closer photo of the panel.");
      setBusy("Preparing the machine page…");
      const config = { name: d.name || "Machine", type: `${d.type || "Appliance"} · AI-read, unverified`, controls: d.controls, restrictions: [], notes: "", recipes: [] };
      const s = await fetch("/api/machines", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: img.dataUrl, config, quick: true }) });
      const sd = await s.json();
      if (!s.ok) throw new Error(sd.error ?? "Couldn't save.");
      router.push(`/m/${sd.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(null);
    }
  };

  return (
    <div className="narrow" style={{ marginInline: 0 }}>
      <span className="badge badge-ai"><I.Spark width={15} height={15} /> Unverified AI assistance</span>
      <h1>Quick mode</h1>
      <p className="lead">No sticker? Photograph any everyday appliance and ask what a button does. Nobody has checked these answers, so always check the label before pressing.</p>
      {!aiLive ? (
        <div className="notice notice-info"><h2><I.Info /> Quick mode needs live AI.</h2><p>This server has no API key. Try the verified demo machine instead.</p><Link className="btn btn-primary btn-sm" href="/m/demo">Open the demo machine</Link></div>
      ) : busy ? (
        <div className="card loading" role="status"><span className="spinner" /><strong>{busy}</strong></div>
      ) : (
        <label className="drop">
          <I.Camera width={44} height={44} />
          <strong style={{ fontSize: 22 }}>Photograph the controls</strong>
          <span className="hint">Washing machines, microwaves, coffee machines, AC remotes, printers…</span>
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) go(f); }} />
        </label>
      )}
      {err && <p className="err" role="alert" style={{ marginTop: 12 }}>{err}</p>}
      <p className="footer-note">Not for gas appliances, medical devices, electrical panels or safety systems.</p>
    </div>
  );
}
