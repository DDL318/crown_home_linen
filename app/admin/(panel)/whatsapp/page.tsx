import Link from "next/link";
import { LiveRefresh } from "@/components/admin/whatsapp";
import { formatWhen } from "@/lib/format";
import { botPaused } from "@/lib/whatsapp/bot";
import { cloudConfigured } from "@/lib/whatsapp/cloud";
import { displayPhone } from "@/lib/whatsapp/phone";
import { listConversations } from "@/lib/whatsapp/store";
import { reasonLabel } from "@/lib/whatsapp/labels";

export default async function WhatsAppPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const all = await listConversations();
  const waiting = all.filter((item) => item.attention);
  const shown = show === "all" ? all : waiting;
  return (
    <div>
      <LiveRefresh />
      <h1 className="font-serif text-5xl">WhatsApp</h1>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        Every chat on the hotline. The assistant answers around the clock. Chats it handed over, new orders, slips, and quotes wait here until someone marks them handled.
        {cloudConfigured() ? "" : " WhatsApp is not connected yet, so replies are saved here but not sent."}
      </p>
      <nav className="mt-6 flex gap-2 text-sm">
        <Link href="/admin/whatsapp" className={`px-3 py-1.5 ${show === "all" ? "text-muted" : "bg-ink text-paper"}`}>
          Waiting ({waiting.length})
        </Link>
        <Link href="/admin/whatsapp?show=all" className={`px-3 py-1.5 ${show === "all" ? "bg-ink text-paper" : "text-muted"}`}>
          All chats ({all.length})
        </Link>
      </nav>
      {shown.length ? (
        <ul className="mt-6 divide-y divide-line border border-line bg-white">
          {shown.map((chat) => (
            <li key={chat.id}>
              <Link href={`/admin/whatsapp/${chat.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-paper sm:flex-row sm:items-center sm:gap-4">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{chat.name || displayPhone(chat.id)}</span>
                  <span className="block truncate text-sm text-muted">{chat.lastPreview}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2 text-xs">
                  {chat.attention ? <span className="bg-gold-strap px-2 py-0.5 text-ink">{reasonLabel[chat.attention.reason]}</span> : null}
                  {botPaused(chat) ? <span className="border border-line px-2 py-0.5 text-muted">Assistant paused</span> : null}
                  <span className="text-muted">{formatWhen(chat.lastMessageAt)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-6 text-sm text-muted">{show === "all" ? "No chats yet." : "Nothing waiting. The assistant has it."}</p>
      )}
    </div>
  );
}
