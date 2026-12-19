// Persistent storage: SQLite via Node's built-in `node:sqlite` (no native deps).
// File: ./data/press-this.db (override with PRESS_THIS_DB). Seeded on first run.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DEMO_ID, seedMachines } from "./demo";
import type { Machine, MachineEvent, ServiceStatus, Ticket } from "./types";

const DB_PATH = process.env.PRESS_THIS_DB || path.join(process.cwd(), "data", "press-this.db");
export const storageKind = "sqlite";

const g = globalThis as unknown as { __ptdb?: DatabaseSync };

function db(): DatabaseSync {
  if (g.__ptdb) return g.__ptdb;
  if (DB_PATH !== ":memory:") mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const d = new DatabaseSync(DB_PATH);
  d.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS machines (id TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, machine_id TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL, json TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS tickets_machine ON tickets(machine_id);
    CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, machine_id TEXT NOT NULL, at TEXT NOT NULL, type TEXT NOT NULL, text TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS events_machine ON events(machine_id);
  `);
  const count = (d.prepare("SELECT COUNT(*) AS n FROM machines").get() as { n: number }).n;
  g.__ptdb = d;
  if (count === 0) seed();
  return d;
}

function seed() {
  for (const m of seedMachines()) saveMachine(m);
}

const ID_RE = /^[a-z0-9]{4,16}$/;
export const isValidId = (id: string) => ID_RE.test(id);

export async function getMachine(id: string): Promise<Machine | null> {
  if (!isValidId(id)) return null;
  const row = db().prepare("SELECT json FROM machines WHERE id = ?").get(id) as { json: string } | undefined;
  if (!row) return null;
  const m = JSON.parse(row.json) as Machine;
  m.status ??= "in_service";
  return m;
}

export async function listMachines(): Promise<Machine[]> {
  const rows = db().prepare("SELECT json FROM machines ORDER BY json_extract(json, '$.name')").all() as Array<{ json: string }>;
  return rows.map((r) => JSON.parse(r.json) as Machine).filter((m) => !m.quick);
}

export async function saveMachine(m: Machine): Promise<void> {
  if (!isValidId(m.id)) throw new Error("bad id");
  db().prepare("INSERT INTO machines (id, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at").run(m.id, JSON.stringify(m), m.updatedAt);
}

export async function setStatus(id: string, status: ServiceStatus, note: string | undefined): Promise<Machine | null> {
  const m = await getMachine(id);
  if (!m) return null;
  m.status = status;
  m.statusNote = note || undefined;
  m.updatedAt = new Date().toISOString();
  await saveMachine(m);
  const label = status === "in_service" ? "In service" : status === "attention" ? "Needs attention" : "Out of service";
  addEvent(id, "status", `${label}${note ? `: ${note}` : ""}`);
  return m;
}

/** Other in-service machines in the same group (a real record, not a guess about occupancy). */
export async function alternativesFor(m: Machine) {
  if (!m.group) return [];
  return (await listMachines())
    .filter((x) => x.id !== m.id && x.group === m.group && x.status === "in_service")
    .map((x) => ({ id: x.id, name: x.name, location: x.location }));
}

export async function resetDemo(): Promise<void> {
  const d = db();
  for (const m of seedMachines()) {
    d.prepare("DELETE FROM tickets WHERE machine_id = ?").run(m.id);
    d.prepare("DELETE FROM events WHERE machine_id = ?").run(m.id);
    await saveMachine(m);
  }
}

export async function putImage(id: string, bytes: Buffer, type: "image/jpeg" | "image/png"): Promise<void> {
  db().prepare("INSERT OR REPLACE INTO images (id, mime, bytes) VALUES (?, ?, ?)").run(id, type, bytes);
}

export async function getImage(id: string): Promise<Buffer | null> {
  if (!isValidId(id)) return null;
  const row = db().prepare("SELECT bytes FROM images WHERE id = ?").get(id) as { bytes: Uint8Array } | undefined;
  return row ? Buffer.from(row.bytes) : null;
}

// ---- Tickets + history ----------------------------------------------------------

export async function createTicket(t: Ticket): Promise<void> {
  db().prepare("INSERT INTO tickets (id, machine_id, status, created_at, json) VALUES (?, ?, ?, ?, ?)").run(t.id, t.machineId, t.status, t.createdAt, JSON.stringify(t));
  addEvent(t.machineId, "ticket", `Report: ${t.summary}`);
}

export async function getTicket(id: string): Promise<Ticket | null> {
  const row = db().prepare("SELECT json FROM tickets WHERE id = ?").get(id) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as Ticket) : null;
}

export async function updateTicket(t: Ticket): Promise<void> {
  db().prepare("UPDATE tickets SET status = ?, json = ? WHERE id = ?").run(t.status, JSON.stringify(t), t.id);
  addEvent(t.machineId, "ticket_update", `Ticket “${t.summary}” → ${t.status.replace("_", " ")}`);
}

export async function listTickets(machineId?: string): Promise<Ticket[]> {
  const rows = (machineId
    ? db().prepare("SELECT json FROM tickets WHERE machine_id = ? ORDER BY created_at DESC").all(machineId)
    : db().prepare("SELECT json FROM tickets ORDER BY created_at DESC LIMIT 200").all()) as Array<{ json: string }>;
  return rows.map((r) => JSON.parse(r.json) as Ticket);
}

export function addEvent(machineId: string, type: MachineEvent["type"], text: string) {
  db().prepare("INSERT INTO events (machine_id, at, type, text) VALUES (?, ?, ?, ?)").run(machineId, new Date().toISOString(), type, text.slice(0, 300));
}

export async function listEvents(machineId?: string, limit = 50): Promise<MachineEvent[]> {
  const rows = (machineId
    ? db().prepare("SELECT id, machine_id, at, type, text FROM events WHERE machine_id = ? ORDER BY id DESC LIMIT ?").all(machineId, limit)
    : db().prepare("SELECT id, machine_id, at, type, text FROM events ORDER BY id DESC LIMIT ?").all(limit)) as Array<{ id: number; machine_id: string; at: string; type: MachineEvent["type"]; text: string }>;
  return rows.map((r) => ({ id: r.id, machineId: r.machine_id, at: r.at, type: r.type, text: r.text }));
}

export { DEMO_ID };
