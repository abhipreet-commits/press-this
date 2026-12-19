import { NextResponse } from "next/server";
import { publish } from "@/lib/bus";
import { isOwner } from "@/lib/owner";
import { alternativesFor, setStatus } from "@/lib/store";
import type { ServiceStatus } from "@/lib/types";

export const runtime = "nodejs";
const STATUSES: ServiceStatus[] = ["in_service", "attention", "out_of_service"];

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isOwner(req)) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  const { id } = await ctx.params;
  const b = await req.json().catch(() => null);
  if (!STATUSES.includes(b?.status)) return NextResponse.json({ error: "Unknown status." }, { status: 400 });
  const note = typeof b.note === "string" ? b.note.slice(0, 200) : undefined;
  const m = await setStatus(id, b.status, note);
  if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });
  publish({ type: "status", machineId: m.id, status: m.status, note: m.statusNote, alternatives: await alternativesFor(m) });
  return NextResponse.json({ ok: true, status: m.status });
}
