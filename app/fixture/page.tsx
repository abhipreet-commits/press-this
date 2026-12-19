import Link from "next/link";
import { Brand } from "@/components/Logo";
import PrintButton from "@/components/PrintButton";

export const metadata = { title: "Printable test panel · Press This" };

export default function FixturePage() {
  return (
    <div className="wrap owner">
      <header className="topbar no-print"><Brand /></header>
      <div className="no-print">
        <div className="eyebrow">Test fixture PT-01 · not a real product</div>
        <h1>Printable test panel</h1>
        <p className="lead">Print this page at 100% (A4 or Letter). It is registered as “Room 204 AC remote”. Point your phone at it from the scan page: the same computer-vision pipeline as for a real remote finds it, tracks it and highlights its buttons. The ArUco marker (ID 7) is a fallback for tracking when features are weak.</p>
        <div className="row" style={{ marginBottom: 16 }}>
          <PrintButton />
          <Link className="btn" href="/m/pt01/scan">Open its scanner</Link>
          <a className="btn btn-ghost" href="/fixture/pt-01.png" download>Download PNG</a>
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/fixture/pt-01.png" alt="Printable test panel PT-01" style={{ width: "min(100%, 680px)", border: "1px solid #ccc" }} />
    </div>
  );
}
