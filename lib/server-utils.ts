// Small server helpers: ids, edit tokens, rate limiting, image validation, URLs.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import os from "node:os";
import type { Machine, PublicMachine } from "./types";

const ALPHA = "abcdefghijkmnpqrstuvwxyz23456789"; // no look-alikes
export function newId(len = 8): string {
  const b = randomBytes(len);
  return Array.from(b, (x) => ALPHA[x % ALPHA.length]).join("");
}

export const newEditToken = () => randomBytes(24).toString("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export function checkToken(m: Machine, token: string | null | undefined): boolean {
  if (!token || !m.editTokenHash) return false;
  const a = Buffer.from(hashToken(token), "hex");
  const b = Buffer.from(m.editTokenHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function toPublic(m: Machine): PublicMachine {
  const { editTokenHash: _omit, ...rest } = m;
  void _omit;
  return rest;
}

// ---- Rate limiting (in-memory, per server instance) ---------------------------
const hits = new Map<string, number[]>();
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) {
    hits.set(key, arr);
    return false;
  }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) hits.clear();
  return true;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

// ---- Image validation ---------------------------------------------------------
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/** Checks real file type from magic bytes and reads dimensions from the header. */
export function inspectImage(buf: Buffer): { type: "image/jpeg" | "image/png"; width: number; height: number } | null {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { type: "image/png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) return null;
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      // SOF0..SOF15 except DHT(C4), JPG(C8), DAC(CC)
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { type: "image/jpeg", height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  }
  return null;
}

export function decodeDataUrl(s: unknown): Buffer | null {
  if (typeof s !== "string") return null;
  const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(s);
  if (!m) return null;
  return Buffer.from(m[2], "base64");
}

// ---- Public base URL for QR codes ---------------------------------------------
export function lanAddress(): string | null {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === "IPv4" && !a.internal) return a.address;
    }
  }
  return null;
}

export function publicBase(host: string | null, proto: string | null): { base: string; localOnly: boolean } {
  const env = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  if (env) return { base: env, localOnly: false };
  const h = host ?? "localhost:3000";
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(h)) {
    const lan = lanAddress();
    const port = h.split(":")[1] ?? "3000";
    if (lan) return { base: `http://${lan}:${port}`, localOnly: false };
    return { base: `http://${h}`, localOnly: true };
  }
  return { base: `${proto ?? "http"}://${h}`, localOnly: false };
}
