import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GuestApp from "@/components/GuestApp";
import { aiEnabled } from "@/lib/ai";
import { toPublic } from "@/lib/server-utils";
import { alternativesFor, getMachine } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const m = await getMachine((await params).id);
  return { title: m ? `${m.name} · Press This` : "Machine not found · Press This" };
}

export default async function MachinePage({ params }: { params: Promise<{ id: string }> }) {
  const m = await getMachine((await params).id);
  if (!m) notFound();
  return <GuestApp machine={toPublic(m)} aiLive={aiEnabled()} alternatives={await alternativesFor(m)} />;
}
