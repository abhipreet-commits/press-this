// Storage behind one small interface.
// - Local development: JSON + images under ./data (no accounts needed).
// - Hosted: Vercel Blob (private blobs, served through /api/img) when BLOB_READ_WRITE_TOKEN is set.
import { promises as fs } from "node:fs";
import path from "node:path";
import { demoMachine, DEMO_ID } from "./demo";
import type { Machine } from "./types";

export interface Report {
  at: string;
  request: string;
  step: number | null;
  note: string;
}

interface Backend {
  readJSON<T>(key: string): Promise<T | null>;
  writeJSON(key: string, value: unknown): Promise<void>;
  readBytes(key: string): Promise<Buffer | null>;
  writeBytes(key: string, bytes: Buffer, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
}

const DATA_DIR = process.env.PRESS_THIS_DATA_DIR || path.join(process.cwd(), "data");

const fsBackend: Backend = {
  async readJSON(key) {
    try {
      return JSON.parse(await fs.readFile(path.join(DATA_DIR, key), "utf8"));
    } catch {
      return null;
    }
  },
  async writeJSON(key, value) {
    const p = path.join(DATA_DIR, key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, JSON.stringify(value, null, 2));
  },
  async readBytes(key) {
    try {
      return await fs.readFile(path.join(DATA_DIR, key));
    } catch {
      return null;
    }
  },
  async writeBytes(key, bytes) {
    const p = path.join(DATA_DIR, key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, bytes);
  },
  async remove(key) {
    await fs.rm(path.join(DATA_DIR, key), { force: true });
  },
};

const blobBackend: Backend = {
  async readJSON(key) {
    const b = await this.readBytes(key);
    return b ? JSON.parse(b.toString("utf8")) : null;
  },
  async writeJSON(key, value) {
    await this.writeBytes(key, Buffer.from(JSON.stringify(value)), "application/json");
  },
  async readBytes(key) {
    const { get } = await import("@vercel/blob");
    const r = await get(key, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200 || !r.stream) return null;
    return Buffer.from(await new Response(r.stream).arrayBuffer());
  },
  async writeBytes(key, bytes, contentType) {
    const { put } = await import("@vercel/blob");
    await put(key, bytes, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType });
  },
  async remove(key) {
    const { del } = await import("@vercel/blob");
    await del(key).catch(() => undefined);
  },
};

const backend: Backend = process.env.BLOB_READ_WRITE_TOKEN ? blobBackend : fsBackend;
export const storageKind = process.env.BLOB_READ_WRITE_TOKEN ? "vercel-blob" : "local-files";

const ID_RE = /^[a-z0-9]{4,16}$/;
export const isValidId = (id: string) => ID_RE.test(id);

export async function getMachine(id: string): Promise<Machine | null> {
  if (!isValidId(id)) return null;
  const saved = await backend.readJSON<Machine>(`machines/${id}.json`);
  if (saved) return saved;
  return id === DEMO_ID ? demoMachine() : null;
}

export async function saveMachine(m: Machine): Promise<void> {
  if (!isValidId(m.id)) throw new Error("bad id");
  await backend.writeJSON(`machines/${m.id}.json`, m);
}

export async function resetDemo(): Promise<void> {
  await backend.remove(`machines/${DEMO_ID}.json`);
  await backend.remove(`reports/${DEMO_ID}.json`);
}

export async function putImage(id: string, bytes: Buffer, type: "image/jpeg" | "image/png"): Promise<void> {
  await backend.writeBytes(`images/${id}`, bytes, type);
}

export async function getImage(id: string): Promise<Buffer | null> {
  if (!isValidId(id)) return null;
  return backend.readBytes(`images/${id}`);
}

export async function addReport(id: string, r: Report): Promise<void> {
  const list = (await backend.readJSON<Report[]>(`reports/${id}.json`)) ?? [];
  list.unshift(r);
  await backend.writeJSON(`reports/${id}.json`, list.slice(0, 100));
}

export async function getReports(id: string): Promise<Report[]> {
  return (await backend.readJSON<Report[]>(`reports/${id}.json`)) ?? [];
}
