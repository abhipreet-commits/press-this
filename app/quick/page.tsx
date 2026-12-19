import { Brand } from "@/components/Logo";
import QuickMode from "@/components/QuickMode";
import { aiEnabled } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const metadata = { title: "Quick mode · Press This" };

export default function QuickPage() {
  return (
    <div className="wrap owner">
      <header className="topbar"><Brand /></header>
      <QuickMode aiLive={aiEnabled()} />
    </div>
  );
}
