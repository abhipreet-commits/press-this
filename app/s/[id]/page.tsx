import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { LogoMark } from "@/components/Logo";
import PrintButton from "@/components/PrintButton";
import { publicBase } from "@/lib/server-utils";
import { getMachine } from "@/lib/store";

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
        <div className="small">Any language · no app needed</div>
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
