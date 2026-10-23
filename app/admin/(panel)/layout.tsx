import { Shell } from "@/components/admin/shell";
import { requireAdmin } from "@/lib/auth";
import { attentionCount } from "@/lib/whatsapp/store";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();
  // Before the WhatsApp tables exist the badge is simply left off.
  const waiting = await attentionCount().catch(() => 0);
  return <Shell email={session.email} badges={{ "/admin/whatsapp": waiting }}>{children}</Shell>;
}
