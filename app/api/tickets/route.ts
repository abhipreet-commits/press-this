import { NextResponse } from "next/server";
import { aiEnabled, structureComplaint } from "@/lib/ai";
import { publish } from "@/lib/bus";
import { structureByRules } from "@/lib/maintenance";
import { clientIp, newId, rateLimit } from "@/lib/server-utils";
import { createTicket, getMachine } from "@/lib/store";
import type { Ticket } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!rateLimit(`ticket:${clientIp(req)}`, 6, 60_000)) return NextResponse.json({ error: "Please wait a minute before sending another report." }, { status: 429 });
  const b = await req.json().catch(() => null);
  const text = typeof b?.text === "string" ? b.text.trim().slice(0, 600) : "";
  if (!text) return NextResponse.json({ error: "Please describe the problem." }, { status: 400 });
  const m = typeof b?.machineId === "string" ? await getMachine(b.machineId) : null;
  if (!m || m.quick) return NextResponse.json({ error: "Reports can only be sent for registered machines." }, { status: 404 });

  let s = structureByRules(text);
  if (aiEnabled()) {
    try {
      const ai = await structureComplaint(m.name, m.type, text);
      // Keep the safety-critical rule flags even if the AI is less cautious.
      s = { ...ai, severity: s.severity === "high" ? "high" : ai.severity, suggestOutOfService: s.suggestOutOfService || ai.suggestOutOfService, needsReview: true, structuredBy: "ai" };
    } catch (e) {
      console.error("[tickets] AI structuring failed, using rules:", e instanceof Error ? e.message : e);
    }
  }
  const now = new Date().toISOString();
  const context = typeof b?.context === "string" ? ` (during: “${b.context.slice(0, 120)}”)` : "";
  const t: Ticket = { id: `t${newId(8)}`.slice(0, 12), machineId: m.id, createdAt: now, updatedAt: now, status: "open", original: text + context, ...s };
  await createTicket(t);
  publish({ type: "ticket", machineId: m.id, ticket: t });
  return NextResponse.json({ ok: true, ticket: { id: t.id, category: t.category, summary: t.summary } });
}
