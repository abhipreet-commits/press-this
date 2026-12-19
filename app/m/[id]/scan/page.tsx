import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Scanner from "@/components/Scanner";
import { aiEnabled } from "@/lib/ai";
import { toPublic } from "@/lib/server-utils";
import { alternativesFor, getMachine } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Scan · Press This" };

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const m = await getMachine((await params).id);
  if (!m || m.quick) notFound();
  return <Scanner machine={toPublic(m)} aiLive={aiEnabled()} alternatives={await alternativesFor(m)} />;
}
