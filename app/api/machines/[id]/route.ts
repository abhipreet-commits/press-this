import { NextResponse } from "next/server";
import { DEMO_EDIT_TOKEN } from "@/lib/demo";
import { applyConfig, ConfigZ } from "@/lib/sanitize";
import { checkToken, toPublic } from "@/lib/server-utils";
import { getMachine, getReports, saveMachine } from "@/lib/store";
import type { Machine } from "@/lib/types";

export const runtime = "nodejs";

function authorised(m: Machine, token: string | null) {
  if (m.quick) return false;
  if (m.demo) return token === DEMO_EDIT_TOKEN;
  return checkToken(m, token);
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = await getMachine(id);
  if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!authorised(m, req.headers.get("x-edit-token"))) return NextResponse.json({ error: "This edit link is not valid." }, { status: 403 });
  return NextResponse.json({ machine: toPublic(m), reports: await getReports(id) });
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const m = await getMachine(id);
  if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!authorised(m, req.headers.get("x-edit-token"))) return NextResponse.json({ error: "This edit link is not valid." }, { status: 403 });
  const parsed = ConfigZ.safeParse((await req.json().catch(() => null))?.config);
  if (!parsed.success) return NextResponse.json({ error: "Some machine details are invalid.", details: parsed.error.issues.slice(0, 5) }, { status: 400 });
  const next = applyConfig(m, parsed.data);
  await saveMachine(next);
  return NextResponse.json({ machine: toPublic(next) });
}
