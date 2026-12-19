"use client";
// Owner command centre: equipment, service status, maintenance tickets, history.
// Updates live over Server-Sent Events; every number shown is counted from records.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { LiveEvent, MachineEvent, PublicMachine, ServiceStatus, Ticket, TicketStatus } from "@/lib/types";
import * as I from "./Icons";

interface Overview { machines: PublicMachine[]; tickets: Ticket[]; events: MachineEvent[] }
const STATUS_LABEL: Record<ServiceStatus, string> = { in_service: "In service", attention: "Needs attention", out_of_service: "Out of service" };
const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleDateString();
};

export default function OwnerDashboard({ defaultKey, aiLive }: { defaultKey: boolean; aiLive: boolean }) {
  const [data, setData] = useState<Overview | null>(null);
  const [auth, setAuth] = useState<"unknown" | "in" | "out">("unknown");
  const [key, setKey] = useState("");
  const [err, setErr] = useState("");
  const [flash, setFlash] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const r = await fetch("/api/owner/overview", { cache: "no-store" });
    if (r.status === 401) return setAuth("out");
    setData(await r.json());
    setAuth("in");
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    if (auth !== "in") return;
    const es = new EventSource("/api/stream?scope=owner");
    es.onmessage = (e) => {
      const ev = JSON.parse(e.data) as LiveEvent;
      if (ev.type === "ticket" && ev.ticket.status === "open" && ev.ticket.createdAt === ev.ticket.updatedAt) {
        setFlash(`New report: ${ev.ticket.summary}`);
        setTimeout(() => setFlash(""), 6000);
      }
      load();
    };
    return () => es.close();
  }, [auth, load]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    const r = await fetch("/api/owner/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }) });
    if (!r.ok) return setErr((await r.json()).error ?? "Sign-in failed");
    load();
  };

  const setStatus = async (id: string, status: ServiceStatus) => {
    const r = await fetch(`/api/machines/${id}/status`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status, note: notes[id] ?? "" }) });
    if (!r.ok) setErr((await r.json()).error ?? "Couldn't change status");
    load();
  };
  const setTicket = async (id: string, status: TicketStatus) => {
    await fetch(`/api/tickets/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
    load();
  };

  if (auth === "unknown") return <div className="card loading"><span className="spinner" /> Loading…</div>;
  if (auth === "out")
    return (
      <form className="narrow card ed-card" style={{ marginInline: 0, marginTop: 20 }} onSubmit={login}>
        <h1 style={{ fontSize: 32 }}>Owner command centre</h1>
        <div className="field">
          <label htmlFor="okey">Owner key</label>
          <input id="okey" className="input" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="current-password" />
        </div>
        {defaultKey && <p className="hint">Local demo: no OWNER_KEY is set, so the key is <code>demo-owner</code>. Set OWNER_KEY before sharing this server.</p>}
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn btn-primary btn-sm">Sign in</button>
      </form>
    );
  if (!data) return null;

  const open = data.tickets.filter((t) => t.status !== "resolved");
  const counts = {
    total: data.machines.length,
    inService: data.machines.filter((m) => m.status === "in_service").length,
    out: data.machines.filter((m) => m.status === "out_of_service").length,
    open: open.length,
  };
  const name = (id: string) => data.machines.find((m) => m.id === id)?.name ?? id;

  return (
    <div className="dash">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          <div className="eyebrow">Demo Hostel · command centre</div>
          <h1 style={{ margin: "6px 0" }}>Equipment</h1>
        </div>
        <span className="badge badge-muted"><span className="live-dot" /> Live updates · {aiLive ? "AI ticket summaries on" : "rule-based ticket summaries"}</span>
      </div>
      {flash && <div className="banner banner-ai" role="status"><I.Flag width={18} height={18} /> {flash}</div>}
      {err && <p className="err" role="alert">{err}</p>}

      <div className="stats">
        <div className="stat"><b>{counts.total}</b><span>machines</span></div>
        <div className="stat"><b>{counts.inService}</b><span>in service</span></div>
        <div className="stat"><b>{counts.out}</b><span>out of service</span></div>
        <div className="stat"><b>{counts.open}</b><span>open tickets</span></div>
      </div>

      <div className="dash-grid">
        <section>
          <h2 className="dash-h">Machines</h2>
          <div className="ctl-list">
            {data.machines.map((m) => {
              const mt = open.filter((t) => t.machineId === m.id);
              return (
                <div key={m.id} className={`card mrow st-${m.status}`}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <div>
                      <strong style={{ fontSize: 19 }}>{m.name}</strong>
                      <div className="hint">{m.location ?? "No location"} · {m.type}</div>
                    </div>
                    <span className={`badge ${m.status === "in_service" ? "badge-ok" : m.status === "attention" ? "badge-ai" : "badge-warn"}`}>
                      {m.status === "in_service" ? <I.Check width={14} height={14} /> : <I.Alert width={14} height={14} />} {STATUS_LABEL[m.status]}
                    </span>
                  </div>
                  {mt.length > 0 && <p className="hint" style={{ margin: "8px 0 0" }}><I.Flag width={14} height={14} style={{ verticalAlign: -2 }} /> {mt.length} open ticket{mt.length > 1 ? "s" : ""}</p>}
                  <div className="row" style={{ marginTop: 10 }}>
                    <input className="input grow" style={{ minHeight: 44 }} placeholder="Note for guests (optional)" value={notes[m.id] ?? ""} onChange={(e) => setNotes({ ...notes, [m.id]: e.target.value })} aria-label={`Status note for ${m.name}`} />
                  </div>
                  <div className="row" style={{ marginTop: 8 }} role="group" aria-label={`Service status of ${m.name}`}>
                    {(["in_service", "attention", "out_of_service"] as ServiceStatus[]).map((s) => (
                      <button key={s} className={`btn btn-sm ${m.status === s ? "btn-dark" : ""}`} aria-pressed={m.status === s} onClick={() => setStatus(m.id, s)}>{STATUS_LABEL[s]}</button>
                    ))}
                  </div>
                  <div className="row" style={{ marginTop: 8, gap: 4 }}>
                    <Link className="btn btn-ghost btn-sm" href={`/m/${m.id}`} target="_blank">Guest page</Link>
                    <Link className="btn btn-ghost btn-sm" href={`/m/${m.id}/scan`} target="_blank"><I.Camera /> Scan</Link>
                    <Link className="btn btn-ghost btn-sm" href={`/edit/${m.id}`}>Edit controls</Link>
                    <Link className="btn btn-ghost btn-sm" href={`/s/${m.id}`}><I.Qr /> Sticker</Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section>
          <h2 className="dash-h">Maintenance tickets</h2>
          {data.tickets.length === 0 && <p className="hint">No reports yet. Guests can report problems from the machine page or the camera view.</p>}
          <div className="ctl-list">
            {data.tickets.map((t) => (
              <div key={t.id} className={`card tk ${t.status === "resolved" ? "tk-done" : ""}`}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <strong>{t.summary}</strong>
                  <span className={`badge ${t.severity === "high" ? "badge-warn" : t.severity === "medium" ? "badge-ai" : "badge-muted"}`}>{t.severity}</span>
                </div>
                <div className="hint">{name(t.machineId)} · {t.category} · {ago(t.createdAt)} · {t.status.replace("_", " ")} · summary by {t.structuredBy === "ai" ? "AI" : "rules"}</div>
                <p className="quote" style={{ fontSize: 16 }}>“{t.original}”</p>
                {t.suggestOutOfService && t.status !== "resolved" && <p className="err" style={{ fontSize: 15, margin: "0 0 8px" }}>Possible safety issue: consider taking the machine out of service.</p>}
                <div className="row">
                  {t.status === "open" && <button className="btn btn-sm" onClick={() => setTicket(t.id, "in_progress")}>Start work</button>}
                  {t.status !== "resolved" && <button className="btn btn-sm btn-dark" onClick={() => setTicket(t.id, "resolved")}><I.Check /> Resolve</button>}
                  {t.status === "resolved" && <button className="btn btn-ghost btn-sm" onClick={() => setTicket(t.id, "open")}>Reopen</button>}
                </div>
              </div>
            ))}
          </div>

          <h2 className="dash-h" style={{ marginTop: 24 }}>History</h2>
          <ol className="history">
            {data.events.map((e) => (
              <li key={e.id}><span className="hint">{ago(e.at)} · {name(e.machineId)}</span><br />{e.text}</li>
            ))}
            {data.events.length === 0 && <li className="hint">Nothing yet.</li>}
          </ol>
        </section>
      </div>
      <div className="row" style={{ marginTop: 24 }}>
        <button className="btn btn-ghost btn-sm" onClick={async () => { await fetch("/api/owner/logout", { method: "POST" }); setAuth("out"); }}>Sign out</button>
        <button className="btn btn-ghost btn-sm" onClick={async () => { if (confirm("Restore the demo machines and delete their tickets and history?")) { await fetch("/api/demo/reset", { method: "POST" }); load(); } }}><I.Restart /> Reset demo data</button>
      </div>
    </div>
  );
}
