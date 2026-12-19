import { NextResponse } from "next/server";
import { publish } from "@/lib/bus";
import { isOwner } from "@/lib/owner";
import { getTicket, updateTicket } from "@/lib/store";
import type { TicketStatus } from "@/lib/types";

export const runtime = "nodejs";
const ST: TicketStatus[] = ["open", "in_progress", "resolved"];

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isOwner(req)) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  const { id } = await ctx.params;
  const b = await req.json().catch(() => null);
  if (!ST.includes(b?.status)) return NextResponse.json({ error: "Unknown status." }, { status: 400 });
  const t = await getTicket(id);
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  t.status = b.status;
  t.updatedAt = new Date().toISOString();
  await updateTicket(t);
  publish({ type: "ticket", machineId: t.machineId, ticket: t });
  return NextResponse.json({ ok: true });
}
