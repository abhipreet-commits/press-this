import { Brand } from "@/components/Logo";
import NewMachine from "@/components/NewMachine";
import { aiEnabled } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const metadata = { title: "Set up a machine · Press This" };

export default function NewPage() {
  return (
    <div className="wrap owner">
      <header className="topbar"><Brand /></header>
      <NewMachine aiLive={aiEnabled()} />
    </div>
  );
}
