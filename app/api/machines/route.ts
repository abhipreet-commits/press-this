import { NextResponse } from "next/server";
import { applyConfig, ConfigZ } from "@/lib/sanitize";
import { clientIp, decodeDataUrl, hashToken, inspectImage, MAX_IMAGE_BYTES, newEditToken, newId, rateLimit } from "@/lib/server-utils";
import { putImage, saveMachine } from "@/lib/store";
import type { Machine } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!rateLimit(`create:${clientIp(req)}`, 10, 60_000)) return NextResponse.json({ error: "Too many machines at once. Please wait a minute." }, { status: 429 });
  const body = await req.json().catch(() => null);
  const bytes = decodeDataUrl(body?.image);
  const info = bytes && inspectImage(bytes);
  if (!bytes || !info || bytes.length > MAX_IMAGE_BYTES) return NextResponse.json({ error: "A valid JPEG or PNG photo is required." }, { status: 400 });
  const parsed = ConfigZ.safeParse(body?.config);
  if (!parsed.success) return NextResponse.json({ error: "Some machine details are invalid.", details: parsed.error.issues.slice(0, 5) }, { status: 400 });

  const id = newId();
  const quick = body?.quick === true;
  const token = quick ? null : newEditToken();
  const now = new Date().toISOString();
  const base: Machine = {
    id,
    name: "",
    type: "",
    image: { src: `/api/img/${id}`, width: info.width, height: info.height },
    controls: [],
    restrictions: [],
    notes: "",
    recipes: [],
    version: 0,
    status: "in_service",
    quick: quick || undefined,
    editTokenHash: token ? hashToken(token) : undefined,
    createdAt: now,
    updatedAt: now,
  };
  const m = applyConfig(base, parsed.data);
  // Quick-mode machines are never owner reviewed and carry no rules.
  if (quick) m.controls = m.controls.map((c) => ({ ...c, status: "ai" }));
  await putImage(id, bytes, info.type);
  await saveMachine(m);
  return NextResponse.json({ id, editToken: token });
}
