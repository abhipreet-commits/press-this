import { NextResponse } from "next/server";
import { AIUnavailable, aiEnabled, detectControls } from "@/lib/ai";
import { clientIp, decodeDataUrl, inspectImage, MAX_IMAGE_BYTES, rateLimit } from "@/lib/server-utils";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const bytes = decodeDataUrl(body?.image);
  if (!bytes) return NextResponse.json({ error: "Please upload a JPEG or PNG photo." }, { status: 400 });
  if (bytes.length > MAX_IMAGE_BYTES) return NextResponse.json({ error: "That photo is too large (max 4 MB)." }, { status: 413 });
  const info = inspectImage(bytes);
  if (!info || info.type !== "image/jpeg") return NextResponse.json({ error: "That file isn't a valid photo." }, { status: 400 });
  if (info.width < 200 || info.height < 200 || info.width > 2600 || info.height > 2600) {
    return NextResponse.json({ error: "Photo size must be between 200 and 2600 pixels per side." }, { status: 400 });
  }
  if (!aiEnabled()) return NextResponse.json({ error: "Live AI isn't switched on (no API key). You can still add controls by hand.", manual: true }, { status: 503 });
  if (!rateLimit(`detect:${clientIp(req)}`, 4, 60_000)) {
    return NextResponse.json({ error: "Please wait a minute before reading another photo." }, { status: 429 });
  }
  try {
    const d = await detectControls(bytes.toString("base64"), info.width, info.height);
    return NextResponse.json(d);
  } catch (e) {
    console.error("[detect] failed:", e instanceof Error ? e.message : e);
    const msg = e instanceof AIUnavailable ? "Live AI isn't available." : "I couldn't read that photo just now.";
    return NextResponse.json({ error: `${msg} You can still add controls by hand.`, manual: true }, { status: 502 });
  }
}
