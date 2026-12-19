// Server-Sent Events: guests subscribe to one machine; owners to everything.
import { bus } from "@/lib/bus";
import { isOwner } from "@/lib/owner";
import { isValidId } from "@/lib/store";
import type { LiveEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const machine = url.searchParams.get("machine");
  const owner = url.searchParams.get("scope") === "owner" && isOwner(req);
  if (!owner && !(machine && isValidId(machine))) return new Response("Bad request", { status: 400 });

  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (e: LiveEvent) => {
        if (!owner && e.machineId !== machine) return;
        // Guests only receive status changes for their machine, never ticket contents.
        if (!owner && e.type !== "status") return;
        controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      };
      bus.on("event", send);
      const ping = setInterval(() => controller.enqueue(enc.encode(`: ping\n\n`)), 20000);
      controller.enqueue(enc.encode(`: connected\n\n`));
      cleanup = () => {
        clearInterval(ping);
        bus.off("event", send);
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try { controller.close(); } catch { /* already closed */ }
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
}
