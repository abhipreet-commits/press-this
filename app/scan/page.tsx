import InstantScan from "@/components/InstantScan";
import { aiEnabled } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const metadata = { title: "Instant scan · Press This" };

export default function ScanPage() {
  return <InstantScan aiLive={aiEnabled()} />;
}
