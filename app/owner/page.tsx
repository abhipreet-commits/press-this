import { Brand } from "@/components/Logo";
import OwnerDashboard from "@/components/OwnerDashboard";
import { aiEnabled } from "@/lib/ai";
import { usingDefaultKey } from "@/lib/owner";

export const dynamic = "force-dynamic";
export const metadata = { title: "Command centre · Press This", robots: { index: false } };

export default function OwnerPage() {
  return (
    <div className="wrap owner">
      <header className="topbar">
        <Brand />
        <nav className="topnav"><a href="/new">+ Add equipment</a></nav>
      </header>
      <OwnerDashboard defaultKey={usingDefaultKey()} aiLive={aiEnabled()} />
    </div>
  );
}
