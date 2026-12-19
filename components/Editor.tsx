"use client";
// Owner editor: correct AI-detected boxes, describe controls, add house rules.
import { useRef, useState, type PointerEvent as RPE } from "react";
import type { Box, Control, ControlKind, Recipe, Restriction } from "@/lib/types";
import * as I from "./Icons";

export interface EditorConfig {
  name: string;
  type: string;
  location?: string;
  group?: string;
  marker?: { id: number; corners: number[] } | null;
  controls: Control[];
  restrictions: Restriction[];
  notes: string;
  recipes: Recipe[];
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "control";
const pct = (v: number) => `${v * 100}%`;

export default function Editor({
  image, initial, saving, error, onSave, saveLabel,
}: {
  image: { src: string; width: number; height: number };
  initial: EditorConfig;
  saving: boolean;
  error?: string;
  onSave: (cfg: EditorConfig) => void;
  saveLabel: string;
}) {
  const [cfg, setCfg] = useState<EditorConfig>(initial);
  const [sel, setSel] = useState<string | null>(initial.controls[0]?.id ?? null);
  const panelRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; mode: "move" | "resize"; sx: number; sy: number; box: Box } | null>(null);

  const selected = cfg.controls.find((c) => c.id === sel) ?? null;
  const unreviewed = cfg.controls.filter((c) => c.status !== "reviewed").length;

  const update = (id: string, patch: Partial<Control>) =>
    setCfg((c) => ({ ...c, controls: c.controls.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));

  const onDown = (e: RPE, id: string, mode: "move" | "resize") => {
    e.stopPropagation();
    e.preventDefault();
    const c = cfg.controls.find((x) => x.id === id);
    if (!c) return;
    setSel(id);
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { id, mode, sx: e.clientX, sy: e.clientY, box: { ...c.box } };
  };
  const onMove = (e: RPE) => {
    const d = drag.current;
    const r = panelRef.current?.getBoundingClientRect();
    if (!d || !r) return;
    const dx = (e.clientX - d.sx) / r.width;
    const dy = (e.clientY - d.sy) / r.height;
    const b = d.box;
    const box =
      d.mode === "move"
        ? { ...b, x: clamp01(Math.min(b.x + dx, 1 - b.w)), y: clamp01(Math.min(b.y + dy, 1 - b.h)) }
        : { ...b, w: Math.max(0.015, Math.min(b.w + dx, 1 - b.x)), h: Math.max(0.015, Math.min(b.h + dy, 1 - b.y)) };
    update(d.id, { box });
  };
  const onUp = () => {
    drag.current = null;
  };

  const addControl = () => {
    const base = "new-control";
    let id = base;
    for (let i = 2; cfg.controls.some((c) => c.id === id); i++) id = `${base}-${i}`;
    const c: Control = { id, label: "New control", kind: "button", box: { x: 0.45, y: 0.42, w: 0.1, h: 0.16 }, function: "", status: "reviewed" };
    setCfg((x) => ({ ...x, controls: [...x.controls, c] }));
    setSel(id);
  };
  const removeControl = (id: string) => {
    setCfg((x) => ({ ...x, controls: x.controls.filter((c) => c.id !== id), restrictions: x.restrictions.filter((r) => r.control !== id) }));
    setSel(null);
  };
  const rename = (id: string, label: string) => {
    // Keep ids stable once created; only the label changes.
    update(id, { label });
  };

  // Restriction form
  const restrictable = cfg.controls.filter((c) => (c.settings?.length ?? 0) > 1);
  const [rControl, setRControl] = useState(restrictable[0]?.id ?? "");
  const [rValue, setRValue] = useState("");
  const [rReason, setRReason] = useState("");
  const rOptions = cfg.controls.find((c) => c.id === rControl)?.settings?.map((s) => s.value) ?? [];

  const addRestriction = () => {
    if (!rControl || !rValue || !rReason.trim()) return;
    setCfg((x) => ({ ...x, restrictions: [...x.restrictions, { id: `r${Date.now().toString(36)}`, control: rControl, value: rValue, reason: rReason.trim() }] }));
    setRValue("");
    setRReason("");
  };

  return (
    <div className="editor">
      <div>
        <div
          ref={panelRef}
          className="panel ed-panel"
          style={{ aspectRatio: `${image.width} / ${image.height}` }}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <div className="panel-inner">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image.src} alt="Control panel being set up" draggable={false} />
          </div>
          {cfg.controls.map((c) => (
            <div
              key={c.id}
              className={`ebox${c.status !== "reviewed" ? " ai" : ""}${c.id === sel ? " sel" : ""}`}
              style={{ left: pct(c.box.x), top: pct(c.box.y), width: pct(c.box.w), height: pct(c.box.h) }}
              onPointerDown={(e) => onDown(e, c.id, "move")}
              role="button"
              tabIndex={0}
              aria-label={`${c.label} box`}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 0.02 : 0.005;
                const m: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
                if (m[e.key]) {
                  e.preventDefault();
                  update(c.id, { box: { ...c.box, x: clamp01(c.box.x + m[e.key][0]), y: clamp01(c.box.y + m[e.key][1]) } });
                }
              }}
              onFocus={() => setSel(c.id)}
            >
              <span className="ebox-label">{c.label}</span>
              {c.id === sel && <span className="handle" onPointerDown={(e) => onDown(e, c.id, "resize")} aria-label="Resize" />}
            </div>
          ))}
        </div>
        <p className="hint" style={{ marginTop: 8 }}>
          Drag a box to move it; drag the yellow dot to resize. Dashed boxes were found by AI and still need your review. Arrow keys nudge the selected box.
        </p>

        <div className="ed-card card" style={{ marginTop: 12 }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>Controls ({cfg.controls.length})</h2>
            <button className="btn btn-sm" onClick={addControl}>+ Add control</button>
          </div>
          {cfg.controls.length === 0 && <p className="hint">No controls yet. Add the buttons, dials and displays guests will need.</p>}
          <div className="ctl-list">
            {cfg.controls.map((c) => (
              <button key={c.id} className={`ctl-row${c.id === sel ? " sel" : ""}`} onClick={() => setSel(c.id)}>
                <span className="grow">
                  <strong>{c.label}</strong>
                  <div className="k">{c.kind}{c.settings?.length ? ` · ${c.settings.length} settings` : ""}{c.holdSeconds ? ` · hold ${c.holdSeconds}s` : ""}</div>
                </span>
                {c.status === "reviewed" ? (
                  <span className="badge badge-ok"><I.Check width={14} height={14} /> Reviewed</span>
                ) : (
                  <span className="badge badge-ai"><I.Spark width={14} height={14} /> AI detected</span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="ed-side">
        <div className="card ed-card">
          <h2>Machine</h2>
          <div className="field">
            <label htmlFor="mname">Name guests will see</label>
            <input id="mname" className="input" value={cfg.name} maxLength={60} onChange={(e) => setCfg({ ...cfg, name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="mtype">Type</label>
            <input id="mtype" className="input" value={cfg.type} maxLength={80} onChange={(e) => setCfg({ ...cfg, type: e.target.value })} />
          </div>
          <div className="row">
            <div className="field grow">
              <label htmlFor="mloc">Location</label>
              <input id="mloc" className="input" value={cfg.location ?? ""} maxLength={80} placeholder="e.g. Laundry room, ground floor" onChange={(e) => setCfg({ ...cfg, location: e.target.value })} />
            </div>
            <div className="field grow">
              <label htmlFor="mgrp">Group (machines that can stand in for each other)</label>
              <input id="mgrp" className="input" value={cfg.group ?? ""} maxLength={40} placeholder="e.g. laundry-ground" onChange={(e) => setCfg({ ...cfg, group: e.target.value })} />
            </div>
          </div>
          <p className="hint" style={{ margin: 0 }}>
            Tracking marker: {cfg.marker ? `ArUco ID ${cfg.marker.id} calibrated from the reference photo.` : "none found in the photo (feature tracking only). Put the printed QR sticker next to the controls before taking the photo to add one."}
          </p>
        </div>

        {selected ? (
          <div className="card ed-card" key={selected.id}>
            <h2>Selected: {selected.label}</h2>
            <div className="field">
              <label htmlFor="clabel">Label (exactly as printed)</label>
              <input id="clabel" className="input" value={selected.label} maxLength={40} onChange={(e) => rename(selected.id, e.target.value)} />
            </div>
            <div className="row">
              <div className="field grow">
                <label htmlFor="ckind">Type</label>
                <select id="ckind" className="select" value={selected.kind} onChange={(e) => update(selected.id, { kind: e.target.value as ControlKind })}>
                  <option value="button">Button</option>
                  <option value="dial">Dial / knob</option>
                  <option value="display">Display</option>
                </select>
              </div>
              <div className="field grow">
                <label htmlFor="crole">Role</label>
                <select id="crole" className="select" value={selected.role ?? ""} onChange={(e) => update(selected.id, { role: (e.target.value || undefined) as Control["role"] })}>
                  <option value="">Normal</option>
                  <option value="power">Power on/off</option>
                  <option value="start">Start</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="cfunc">What it does</label>
              <input id="cfunc" className="input" value={selected.function} maxLength={200} onChange={(e) => update(selected.id, { function: e.target.value })} />
            </div>
            {selected.kind !== "display" && (
              <div className="field">
                <label htmlFor="cset">{selected.kind === "dial" ? "Dial positions, in order" : "Values it cycles through, in order"} (comma-separated)</label>
                <input
                  id="cset" className="input"
                  defaultValue={selected.settings?.map((s) => s.value).join(", ") ?? ""}
                  placeholder={selected.kind === "dial" ? "Cotton, Synthetics, Wool" : "20°C, 30°C, 40°C"}
                  onBlur={(e) => {
                    const values = e.target.value.split(",").map((v) => v.trim()).filter(Boolean).slice(0, 30);
                    const old = new Map(selected.settings?.map((s) => [s.value, s]) ?? []);
                    update(selected.id, { settings: values.length ? values.map((v) => old.get(v) ?? { value: v }) : undefined });
                  }}
                />
              </div>
            )}
            {selected.kind === "button" && (
              <div className="field">
                <label htmlFor="chold">Hold time in seconds (only if it must be held)</label>
                <input id="chold" className="input" type="number" min={0} max={30} value={selected.holdSeconds ?? ""} onChange={(e) => update(selected.id, { holdSeconds: Number(e.target.value) > 0 ? Math.min(30, Math.round(Number(e.target.value))) : undefined })} />
              </div>
            )}
            <div className="row" style={{ justifyContent: "space-between" }}>
              <label className="switch">
                <input type="checkbox" checked={selected.status === "reviewed"} onChange={(e) => update(selected.id, { status: e.target.checked ? "reviewed" : "ai" })} />
                I&apos;ve checked this control
              </label>
              <button className="btn btn-ghost btn-sm" onClick={() => removeControl(selected.id)} style={{ color: "var(--warn)" }}>Delete</button>
            </div>
          </div>
        ) : (
          <div className="card ed-card"><p className="hint" style={{ margin: 0 }}>Select a box or a control in the list to edit it.</p></div>
        )}

        <div className="card ed-card">
          <h2>House rules</h2>
          {cfg.restrictions.map((r) => (
            <div key={r.id} className="restr">
              <span><strong>{cfg.controls.find((c) => c.id === r.control)?.label}: {r.value}</strong> is blocked. “{r.reason}”</span>
              <button className="btn btn-ghost btn-sm" aria-label="Remove rule" onClick={() => setCfg({ ...cfg, restrictions: cfg.restrictions.filter((x) => x.id !== r.id) })}>✕</button>
            </div>
          ))}
          {restrictable.length > 0 ? (
            <>
              <div className="row">
                <select className="select grow" aria-label="Control" value={rControl} onChange={(e) => { setRControl(e.target.value); setRValue(""); }}>
                  {restrictable.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
                <select className="select grow" aria-label="Setting to block" value={rValue} onChange={(e) => setRValue(e.target.value)}>
                  <option value="">Block setting…</option>
                  {rOptions.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
              <input className="input" style={{ marginTop: 8 }} placeholder="Why? Guests will see this." value={rReason} maxLength={300} onChange={(e) => setRReason(e.target.value)} />
              <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={addRestriction} disabled={!rValue || !rReason.trim()}>Add rule</button>
            </>
          ) : (
            <p className="hint">Add settings to a dial or button to block specific settings.</p>
          )}
          <div className="field" style={{ marginTop: 14 }}>
            <label htmlFor="notes">Notes for guests (optional)</label>
            <textarea id="notes" className="textarea" value={cfg.notes} maxLength={2000} placeholder="e.g. Detergent goes in compartment II. Please empty the lint filter." onChange={(e) => setCfg({ ...cfg, notes: e.target.value })} />
          </div>
        </div>
      </div>

      <div className="save-bar" style={{ gridColumn: "1 / -1" }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="hint">
            {unreviewed > 0 ? `${unreviewed} control${unreviewed > 1 ? "s" : ""} still need your review.` : "All controls reviewed."}
            {error && <span className="err" role="alert"> {error}</span>}
          </span>
          <div className="row">
            {unreviewed > 0 && (
              <button className="btn btn-sm" onClick={() => setCfg({ ...cfg, controls: cfg.controls.map((c) => ({ ...c, status: "reviewed" })) })}>
                <I.Check /> I&apos;ve checked all boxes
              </button>
            )}
            <button className="btn btn-primary btn-sm" disabled={saving || !cfg.name.trim() || cfg.controls.length === 0} onClick={() => onSave({ ...cfg, controls: cfg.controls.map((c) => ({ ...c, id: c.id || slug(c.label) })) })}>
              {saving ? "Saving…" : saveLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
