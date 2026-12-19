import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { LogoMark } from "@/components/Logo";
import PrintButton from "@/components/PrintButton";
import { publicBase } from "@/lib/server-utils";
import { getMachine } from "@/lib/store";
import aruco from "@/lib/aruco-4x4.json";

const STICKER_MARKER = 11;
function Marker({ id }: { id: number }) {
  const rows = (aruco as Record<string, string[]>)[String(id)];
  return (
    <svg viewBox="-1 -1 8 8" width="100%" height="100%" aria-label={`Tracking marker ${id}`} shapeRendering="crispEdges">
      <rect x="-1" y="-1" width="8" height="8" fill="#fff" />
      {rows.flatMap((r, y) => [...r].map((b, x) => (b === "0" ? <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill="#17181a" /> : null)))}
    </svg>
  );
}

export const dynamic = "force-dynamic";
export const metadata = { title: "QR sticker · Press This" };

export default async function StickerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = await getMachine(id);
  if (!m) notFound();
  const h = await headers();
  const { base, localOnly } = publicBase(h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto"));
  const url = `${base}/m/${m.id}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#17181a", light: "#ffffff" } });
  const short = url.replace(/^https?:\/\//, "");

  return (
    <main className="sticker-page">
      <div className="sticker" aria-label="Printable QR sticker">
        <div className="row" style={{ gap: "2mm", justifyContent: "center", fontWeight: 800, fontSize: "5mm" }}>
          <LogoMark size={26} /> Press This
        </div>
        <div className="big">Scan me.<br />Ask me anything.</div>
        <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="mname">{m.name}</div>
        <div className="row" style={{ gap: "3mm", justifyContent: "center" }}>
          <div style={{ width: "16mm", height: "16mm" }}><Marker id={m.marker?.id ?? STICKER_MARKER} /></div>
          <div className="small" style={{ textAlign: "left" }}>Any language · no app needed<br /><span style={{ fontWeight: 500 }}>Square = camera tracking marker</span></div>
        </div>
        <div className="url">{short}</div>
      </div>
      <div className="no-print narrow" style={{ display: "grid", gap: 12, justifyItems: "center", textAlign: "center" }}>
        {localOnly && (
          <p className="err">This QR points to localhost, so phones can&apos;t open it. Set PUBLIC_BASE_URL or open this page via your network address.</p>
        )}
        <p className="hint" style={{ margin: 0 }}>The code opens <a href={url}>{short}</a>. Phones must be able to reach this address (same Wi-Fi for a laptop demo, or a deployed URL).</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <PrintButton />
          <Link className="btn" href={`/m/${m.id}`}>Open guest page</Link>
        </div>
      </div>
    </main>
  );
}
