// Owner authentication for the command centre: one property key, held in an
// httpOnly cookie as a SHA-256 hash. Set OWNER_KEY in production.
import { createHash, timingSafeEqual } from "node:crypto";

export const OWNER_COOKIE = "pt_owner";
export const DEFAULT_OWNER_KEY = "demo-owner";
export const ownerKey = () => process.env.OWNER_KEY || DEFAULT_OWNER_KEY;
export const usingDefaultKey = () => !process.env.OWNER_KEY;
export const keyHash = (k: string) => createHash("sha256").update(`press-this:${k}`).digest("hex");

export function isOwner(req: Request): boolean {
  const cookie = req.headers.get("cookie") ?? "";
  const m = new RegExp(`(?:^|;\\s*)${OWNER_COOKIE}=([a-f0-9]{64})`).exec(cookie);
  if (!m) return false;
  const a = Buffer.from(m[1], "hex"), b = Buffer.from(keyHash(ownerKey()), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
