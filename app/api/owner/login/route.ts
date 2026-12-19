import { NextResponse } from "next/server";
import { keyHash, OWNER_COOKIE, ownerKey } from "@/lib/owner";
import { clientIp, rateLimit } from "@/lib/server-utils";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!rateLimit(`login:${clientIp(req)}`, 8, 60_000)) return NextResponse.json({ error: "Too many attempts. Wait a minute." }, { status: 429 });
  const body = await req.json().catch(() => null);
  if (typeof body?.key !== "string" || keyHash(body.key) !== keyHash(ownerKey())) return NextResponse.json({ error: "That owner key is not right." }, { status: 403 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(OWNER_COOKIE, keyHash(ownerKey()), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12, secure: new URL(req.url).protocol === "https:" });
  return res;
}
