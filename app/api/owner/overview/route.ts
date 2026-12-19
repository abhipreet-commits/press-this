import { NextResponse } from "next/server";
import { isOwner } from "@/lib/owner";
import { toPublic } from "@/lib/server-utils";
import { listEvents, listMachines, listTickets } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isOwner(req)) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  const [machines, tickets, events] = await Promise.all([listMachines(), listTickets(), listEvents(undefined, 60)]);
  return NextResponse.json({ machines: machines.map(toPublic), tickets, events });
}
