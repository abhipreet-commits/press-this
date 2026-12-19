import Link from "next/link";
import { Brand } from "@/components/Logo";

export default function NotFound() {
  return (
    <main className="narrow" style={{ paddingTop: 16 }}>
      <header className="topbar"><Brand /></header>
      <div className="notice notice-info" style={{ marginTop: 24 }}>
        <h2>We couldn&apos;t find that machine.</h2>
        <p>The QR code or link may be out of date. Ask the owner for a new sticker.</p>
        <div className="row" style={{ marginTop: 12 }}>
          <Link className="btn btn-primary btn-sm" href="/m/demo">Try the demo machine</Link>
          <Link className="btn btn-sm" href="/">Home</Link>
        </div>
      </div>
    </main>
  );
}
