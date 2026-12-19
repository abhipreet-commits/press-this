import { NextResponse } from "next/server";
import { AIUnavailable, aiEnabled, interpret } from "@/lib/ai";
import { findOffline, normPhrase } from "@/lib/demo";
import { guessLang, ui } from "@/lib/i18n";
import { toResponse } from "@/lib/respond";
import { isUnsafeRequest } from "@/lib/safety";
import { clientIp, inspectImage, rateLimit } from "@/lib/server-utils";
import { getImage, getMachine } from "@/lib/store";
import { applyConfig, ConfigZ } from "@/lib/sanitize";
import { LANGS, type Lang, type PlanResponse } from "@/lib/types";

export const runtime = "nodejs";

// Cached validated answers. Key includes machine version, so any owner edit invalidates it.
const cache = new Map<string, PlanResponse>();

export async function POST(req: Request) {
  let body: { machineId?: unknown; text?: unknown; lang?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ kind: "error", message: "Bad request." } satisfies PlanResponse, { status: 400 });
  }
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const forced = LANGS.includes(body.lang as Lang) ? (body.lang as Lang) : undefined;
  if (!text || text.length > 500) {
    return NextResponse.json({ kind: "error", message: "Please type a request (up to 500 characters)." } satisfies PlanResponse, { status: 400 });
  }
  // Instant mode: an unverified, never-stored machine built from on-device detection.
  const transient = (body as { transient?: unknown }).transient;
  let m = typeof body.machineId === "string" ? await getMachine(body.machineId) : null;
  if (!m && transient) {
    const parsed = ConfigZ.safeParse({ ...(transient as object), restrictions: [], recipes: [], notes: "" });
    if (!parsed.success) return NextResponse.json({ kind: "error", message: "Detected controls were invalid." } satisfies PlanResponse, { status: 400 });
    const now = new Date().toISOString();
    m = applyConfig({ id: "instant", name: "", type: "", image: { src: "", width: 1, height: 1 }, controls: [], restrictions: [], notes: "", recipes: [], version: 0, status: "in_service", quick: true, createdAt: now, updatedAt: now }, parsed.data);
    m.controls = m.controls.map((c) => ({ ...c, status: "ai" }));
  }
  if (!m) return NextResponse.json({ kind: "error", message: "This machine could not be found." } satisfies PlanResponse, { status: 404 });

  const lang = forced ?? guessLang(text);
  if (m.status === "out_of_service") {
    return NextResponse.json({ kind: "error", message: "This machine is temporarily out of service." } satisfies PlanResponse, { status: 409 });
  }
  if (isUnsafeRequest(text)) {
    return NextResponse.json({ kind: "unsafe", message: ui("unsafe", lang), language: lang, source: "ai" } satisfies PlanResponse);
  }

  const key = `${m.id}:${m.version}:${forced ?? "auto"}:${normPhrase(text)}`;
  const hit = m.id === "instant" ? undefined : cache.get(key);
  if (hit) return NextResponse.json(hit.kind === "guide" ? { ...hit, cached: true } : hit);

  const offlineAvailable = Boolean(m.demo && findOffline(text));
  if (!aiEnabled()) {
    return NextResponse.json({ kind: "error", message: "Live AI isn't switched on for this server (no API key).", offlineAvailable } satisfies PlanResponse, { status: 503 });
  }
  if (!rateLimit(`plan:${clientIp(req)}`, 12, 60_000)) {
    return NextResponse.json({ kind: "error", message: "Lots of requests right now. Please wait a few seconds and try again.", retryable: true, offlineAvailable } satisfies PlanResponse, { status: 429 });
  }

  try {
    let image: { data: string; mediaType: "image/jpeg" | "image/png" } | undefined;
    if (m.quick) {
      const bytes = await getImage(m.id);
      const info = bytes && inspectImage(bytes);
      if (bytes && info) image = { data: bytes.toString("base64"), mediaType: info.type };
    }
    const it = await interpret(m, text, forced, image);
    const res: PlanResponse =
      "refused" in it ? { kind: "unsafe", message: ui("unsafe", lang), language: lang, source: "ai" } : toResponse(m, it, "ai", text, forced);
    if (cache.size > 500) cache.clear();
    if (m.id !== "instant") cache.set(key, res);
    return NextResponse.json(res);
  } catch (e) {
    const unavailable = e instanceof AIUnavailable;
    console.error("[plan] AI call failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { kind: "error", message: unavailable ? "Live AI isn't available right now." : "I couldn't reach the AI just now. Check the connection and try again.", retryable: true, offlineAvailable } satisfies PlanResponse,
      { status: 502 },
    );
  }
}
