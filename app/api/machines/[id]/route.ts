import { NextResponse } from "next/server";
import { DEMO_EDIT_TOKEN } from "@/lib/demo";
import { isOwner } from "@/lib/owner";
import { publish } from "@/lib/bus";
import { applyConfig, ConfigZ } from "@/lib/sanitize";
import { checkToken, toPublic } from "@/lib/server-utils";
import { getMachine, listTickets, saveMachine, addEvent } from "@/lib/store";
import type { Machine } from "@/lib/types";

export const runtime = "nodejs";

function authorised(m: Machine, token: string | null, req: Request) {
  if (m.quick) return false;
  if (isOwner(req)) return true;
  if (m.demo) return token === DEMO_EDIT_TOKEN;
  return checkToken(m, token);
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = await getMachine(id);
  if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!authorised(m, req.headers.get("x-edit-token"), req)) return NextResponse.json({ error: "This edit link is not valid." }, { status: 403 });
  return NextResponse.json({ machine: toPublic(m), reports: (await listTickets(id)).map((t) => ({ at: t.createdAt, request: t.summary, step: null, note: `${t.category} · ${t.status}` })) });
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = await getMachine(id);
  if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!authorised(m, req.headers.get("x-edit-token"), req)) return NextResponse.json({ error: "This edit link is not valid." }, { status: 403 });
  const parsed = ConfigZ.safeParse((await req.json().catch(() => null))?.config);
  if (!parsed.success) return NextResponse.json({ error: "Some machine details are invalid.", details: parsed.error.issues.slice(0, 5) }, { status: 400 });
  const next = applyConfig(m, parsed.data);
  await saveMachine(next);
  addEvent(next.id, "edit", `Configuration updated (v${next.version})`);
  publish({ type: "machine", machineId: next.id });
  return NextResponse.json({ machine: toPublic(next) });
}
