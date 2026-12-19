import { NextResponse } from "next/server";
import { publish } from "@/lib/bus";
import { alternativesFor, resetDemo } from "@/lib/store";
import { seedMachines } from "@/lib/demo";

export const runtime = "nodejs";

// Restores the seeded demo machines (and clears their tickets/history).
// Owner-created equipment is never touched.
export async function POST() {
  await resetDemo();
  for (const m of seedMachines()) publish({ type: "status", machineId: m.id, status: m.status, alternatives: await alternativesFor(m) });
  return NextResponse.json({ ok: true });
}
