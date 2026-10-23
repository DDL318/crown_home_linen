"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { getSnapshot, updateOrder } from "@/lib/repo";
import { sendOrderAlert } from "@/lib/whatsapp/alerts";
import { replyWindowOpen } from "@/lib/whatsapp/bot";
import { sendText } from "@/lib/whatsapp/cloud";
import { waIdFromPhone } from "@/lib/whatsapp/phone";
import { addMessage, getConversation, updateConversation } from "@/lib/whatsapp/store";
import type { WaConversation } from "@/lib/whatsapp/types";

const HOUR = 60 * 60 * 1000;

// Replying answers the customer, but a slip still waits for Mark paid.
function keepSlip(attention: WaConversation["attention"]) {
  return attention?.reason === "slip" ? attention : null;
}

function refresh(conversationId?: string) {
  revalidatePath("/admin/whatsapp");
  if (conversationId) revalidatePath(`/admin/whatsapp/${conversationId}`);
}

export async function sendReplyAction(conversationId: string, text: string) {
  const session = await requireAdmin();
  const body = text.trim();
  if (!body) return { error: "Write a reply first." };
  const conversation = await getConversation(conversationId);
  if (!conversation) return { error: "That chat is gone." };
  if (!replyWindowOpen(conversation)) {
    return { error: "It is more than 24 hours since the customer wrote, so WhatsApp will not deliver a typed reply. Ask them to message the hotline, or call them." };
  }
  const sent = await sendText(conversationId, body);
  if (!sent.ok) return { error: sent.error };
  const at = new Date().toISOString();
  await addMessage({
    id: sent.id,
    conversationId,
    author: "staff_web",
    kind: "text",
    text: body,
    mediaId: "",
    mediaPath: "",
    mimeType: "",
    delivery: "sent",
    error: "",
    staffEmail: session.email,
    createdAt: at,
  });
  // A person is talking now: the assistant steps back for 12 hours.
  await updateConversation(conversationId, (current) => ({
    ...current,
    lastMessageAt: at,
    lastPreview: body.slice(0, 140),
    botPausedUntil: new Date(Date.now() + 12 * HOUR).toISOString(),
    attention: keepSlip(current.attention),
  }));
  refresh(conversationId);
  return { ok: true as const };
}

export async function setBotPausedAction(conversationId: string, paused: boolean) {
  await requireAdmin();
  await updateConversation(conversationId, (current) => ({
    ...current,
    // Paused by hand means paused until someone resumes it.
    botPausedUntil: paused ? new Date(Date.now() + 365 * 24 * HOUR).toISOString() : null,
  }));
  refresh(conversationId);
  return { ok: true as const };
}

export async function clearAttentionAction(conversationId: string) {
  await requireAdmin();
  await updateConversation(conversationId, (current) => ({ ...current, attention: null }));
  refresh(conversationId);
  return { ok: true as const };
}

// The one step the assistant is never allowed to take.
export async function markPaidAction(orderId: string) {
  const session = await requireAdmin();
  const snapshot = await getSnapshot();
  const order = snapshot.orders.find((item) => item.id === orderId);
  if (!order) return { error: "Order not found." };
  if (order.payment?.status === "paid") return { error: "Already marked paid." };
  await updateOrder(orderId, {
    payment: {
      status: "paid",
      slipMessageIds: order.payment?.slipMessageIds ?? [],
      confirmedBy: session.email,
      confirmedAt: new Date().toISOString(),
    },
    status: order.status === "new" || order.status === "accepted" ? "confirmed" : undefined,
    activity: "Payment received.",
    activityVisible: true,
    author: session.email,
  });
  const sent = await sendOrderAlert({ ...order, status: "confirmed" }, "paid", snapshot.settings).catch((error: Error) => ({ ok: false as const, error: error.message }));
  const chat = await getConversation(waIdFromPhone(order.phone));
  if (chat?.attention?.reason === "slip") await updateConversation(chat.id, (current) => ({ ...current, attention: null }));
  revalidatePath("/", "layout");
  return { ok: true as const, whatsapp: sent.ok ? "sent" : sent.error };
}
