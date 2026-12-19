import { Brand } from "@/components/Logo";
import EditMachine from "@/components/EditMachine";

export const metadata = { title: "Edit machine · Press This", robots: { index: false } };

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="wrap owner">
      <header className="topbar"><Brand /></header>
      <EditMachine id={id} />
    </div>
  );
}
