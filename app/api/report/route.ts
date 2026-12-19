import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/server-utils";
import { addReport, getMachine } from "@/lib/store";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b.machineId !== "string") return NextResponse.json({ ok: false }, { status: 400 });
  if (!rateLimit(`report:${clientIp(req)}`, 5, 60_000)) return NextResponse.json({ ok: false }, { status: 429 });
  const m = await getMachine(b.machineId);
  if (!m) return NextResponse.json({ ok: false }, { status: 404 });
  await addReport(m.id, {
    at: new Date().toISOString(),
    request: String(b.request ?? "").slice(0, 300),
    step: Number.isInteger(b.step) ? b.step : null,
    note: String(b.note ?? "").slice(0, 500),
  });
  return NextResponse.json({ ok: true });
}
