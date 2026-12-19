"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { PublicMachine } from "@/lib/types";
import Editor, { type EditorConfig } from "./Editor";
import * as I from "./Icons";

interface Report { at: string; request: string; step: number | null; note: string }
type State = { s: "loading" } | { s: "denied"; msg: string } | { s: "ready"; m: PublicMachine; reports: Report[]; token: string };

export default function EditMachine({ id }: { id: string }) {
  const [st, setSt] = useState<State>({ s: "loading" });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string>();
  const [savedAt, setSavedAt] = useState<string>();

  useEffect(() => {
    // Token is read from the URL on the client only, and sent as a header (never logged in query strings server-side).
    const token = new URLSearchParams(location.search).get("k") ?? "";
    fetch(`/api/machines/${encodeURIComponent(id)}`, { headers: { "x-edit-token": token } })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) return setSt({ s: "denied", msg: d.error ?? "This edit link is not valid." });
        setSt({ s: "ready", m: d.machine, reports: d.reports, token });
      })
      .catch(() => setSt({ s: "denied", msg: "Couldn't load the machine. Check your connection." }));
  }, [id]);

  if (st.s === "loading") return <div className="card loading"><span className="spinner" /> Loading machine…</div>;
  if (st.s === "denied")
    return (
      <div className="notice notice-warn narrow" style={{ marginInline: 0 }}>
        <h2><I.Lock /> {st.msg}</h2>
        <p>Owners get a private edit link when they save a machine. Guests can still use the public page.</p>
        <Link className="btn btn-sm" href={`/m/${id}`}>Open guest page</Link>
      </div>
    );

  const { m } = st;
  const save = async (cfg: EditorConfig) => {
    setSaving(true);
    setErr(undefined);
    try {
      const r = await fetch(`/api/machines/${m.id}`, { method: "PUT", headers: { "content-type": "application/json", "x-edit-token": st.token }, body: JSON.stringify({ config: cfg }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Save failed");
      setSt({ ...st, m: d.machine });
      setSavedAt(new Date().toLocaleTimeString());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="eyebrow">Owner · private edit link{m.demo ? " · demo machine (anyone may edit; Reset demo restores it)" : ""}</div>
      <h1>{m.name}</h1>
      <div className="row" style={{ marginBottom: 16 }}>
        <Link className="btn btn-sm" href={`/m/${m.id}`} target="_blank">Preview as guest <I.Arrow /></Link>
        <Link className="btn btn-sm" href={`/s/${m.id}`}><I.Qr /> QR sticker</Link>
        {savedAt && <span className="badge badge-ok" role="status"><I.Check width={14} height={14} /> Saved at {savedAt}. Cached answers were cleared.</span>}
      </div>
      {st.reports.length > 0 && (
        <div className="notice notice-info" style={{ marginBottom: 16 }}>
          <h2><I.Flag /> Guest reports ({st.reports.length})</h2>
          {st.reports.slice(0, 5).map((r, i) => (
            <p key={i} style={{ fontSize: 16 }}>
              <strong>{new Date(r.at).toLocaleString()}</strong> · “{r.request}”{r.step ? ` · step ${r.step}` : ""}{r.note ? ` · ${r.note}` : ""}
            </p>
          ))}
        </div>
      )}
      <Editor
        key={m.version}
        image={m.image}
        initial={{ name: m.name, type: m.type, location: m.location, group: m.group, marker: m.marker ?? null, controls: m.controls, restrictions: m.restrictions, notes: m.notes, recipes: m.recipes }}
        saving={saving}
        error={err}
        onSave={save}
        saveLabel="Save changes"
      />
    </div>
  );
}
