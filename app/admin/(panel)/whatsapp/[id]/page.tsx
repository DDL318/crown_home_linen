import Link from "next/link";
import { notFound } from "next/navigation";
import { ChatControls, LiveRefresh, ReplyBox } from "@/components/admin/whatsapp";
import { formatMoney, formatWhen } from "@/lib/format";
import { statusLabel } from "@/lib/order-status";
import { getStorefront, ordersForPhone } from "@/lib/repo";
import { botPaused, replyWindowOpen } from "@/lib/whatsapp/bot";
import { reasonLabel } from "@/lib/whatsapp/labels";
import { displayPhone } from "@/lib/whatsapp/phone";
import { getConversation, listMessages } from "@/lib/whatsapp/store";
import type { WaMessage } from "@/lib/whatsapp/types";

const authorLabel: Record<WaMessage["author"], string> = {
  customer: "",
  bot: "Assistant",
  staff_app: "Crown, from the phone",
  staff_web: "Crown",
};

function Bubble({ message }: { message: WaMessage }) {
  const mine = message.author !== "customer";
  const media = message.kind === "image" || message.kind === "document" || message.kind === "audio";
  const src = `/api/admin/whatsapp/media/${encodeURIComponent(message.id)}`;
  return (
    <li className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] border px-3 py-2 text-sm sm:max-w-[70%] ${mine ? "border-mist bg-paper" : "border-line bg-white"}`}>
        {mine ? <p className="mb-1 text-[11px] uppercase tracking-[0.12em] text-muted">{authorLabel[message.author]}{message.staffEmail ? ` · ${message.staffEmail}` : ""}</p> : null}
        {media && message.mediaPath ? (
          message.kind === "image" ? (
            <a href={src} target="_blank" rel="noreferrer">
              <img src={src} alt="Sent by the customer" className="mb-2 max-h-72 w-auto border border-line object-contain" />
            </a>
          ) : message.kind === "audio" ? (
            <audio controls src={src} className="mb-2 w-full" />
          ) : (
            <a href={src} target="_blank" rel="noreferrer" className="mb-2 block underline">
              Open the document
            </a>
          )
        ) : media ? (
          <p className="mb-1 text-muted">[{message.kind === "audio" ? "Voice note" : message.kind === "image" ? "Photo" : "Document"}, not saved]</p>
        ) : null}
        {message.text ? <p className="whitespace-pre-wrap break-words">{message.text}</p> : null}
        <p className="mt-1 text-[11px] text-muted">
          {formatWhen(message.createdAt)}
          {message.delivery && mine ? ` · ${message.delivery}` : ""}
          {message.error ? ` · ${message.error}` : ""}
        </p>
      </div>
    </li>
  );
}

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const conversation = await getConversation(id);
  if (!conversation) notFound();
  const [messages, orders, storefront] = await Promise.all([listMessages(id, 200), ordersForPhone(id), getStorefront()]);
  const paused = botPaused(conversation);
  const windowOpen = replyWindowOpen(conversation);
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <LiveRefresh />
      <div className="min-w-0">
        <Link href="/admin/whatsapp" className="text-sm text-muted">
          ← All chats
        </Link>
        <h1 className="mt-2 font-serif text-4xl break-words">{conversation.name || displayPhone(id)}</h1>
        <p className="mt-1 text-sm text-muted">
          <a href={`https://wa.me/${id}`} target="_blank" rel="noreferrer">
            {displayPhone(id)}
          </a>
          {paused ? " · assistant paused" : " · assistant answering"}
        </p>
        {conversation.attention ? (
          <p className="mt-4 border border-gold-strap bg-white p-3 text-sm">
            <strong>{reasonLabel[conversation.attention.reason]}:</strong> {conversation.attention.note}
          </p>
        ) : null}
        <div className="mt-4">
          <ChatControls conversationId={id} paused={paused} attention={Boolean(conversation.attention)} />
        </div>
        <ul className="mt-6 space-y-3">
          {messages.map((message) => (
            <Bubble key={message.id} message={message} />
          ))}
        </ul>
        <div className="mt-6">
          <ReplyBox conversationId={id} windowOpen={windowOpen} />
        </div>
      </div>
      <aside className="space-y-3">
        <h2 className="font-serif text-2xl">Orders on this number</h2>
        {orders.length ? (
          <ul className="space-y-2 text-sm">
            {orders.slice(0, 10).map((order) => (
              <li key={order.id} className="border border-line bg-white p-3">
                <Link href={`/admin/orders/${order.id}`} className="font-medium">
                  {order.number}
                </Link>
                <p className="text-muted">
                  {statusLabel(order.status)} · {formatMoney(order.subtotal, storefront.settings.currency)}
                </p>
                {order.payment ? (
                  <p className={order.payment.status === "slip_received" ? "font-medium" : "text-muted"}>
                    {order.payment.status === "paid" ? "Paid" : order.payment.status === "slip_received" ? "Slip to check" : "Awaiting payment"}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">None yet.</p>
        )}
      </aside>
    </div>
  );
}
