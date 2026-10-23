import "server-only";

import type { Order, OrderStatus, Settings } from "@/lib/types";
import { sendTemplate, sendText } from "@/lib/whatsapp/cloud";
import { waIdFromPhone } from "@/lib/whatsapp/phone";
import { addMessage, getConversation, updateConversation } from "@/lib/whatsapp/store";

const DAY = 24 * 60 * 60 * 1000;

export type OrderAlert = OrderStatus | "paid";

// One plain line per change the customer would want to hear about. The rest
// (accepted, new) stay quiet.
export function alertLine(alert: OrderAlert, order: Pick<Order, "number" | "address">, settings: Pick<Settings, "storeName">) {
  const collecting = order.address === "Collect from the shop";
  switch (alert) {
    case "paid":
      return `We have checked your payment for order ${order.number}. Thank you.`;
    case "confirmed":
      return `Order ${order.number} is confirmed.`;
    case "packed":
      return collecting ? `Order ${order.number} is packed and ready to collect from the shop.` : `Order ${order.number} is packed and waiting for the lorry transport.`;
    case "shipped":
      return `Order ${order.number} is with the lorry transport service. Please pay the delivery charge to them when it arrives.`;
    case "fulfilled":
      return `Order ${order.number} is delivered. Thank you for buying from ${settings.storeName}.`;
    case "cancelled":
      return `Order ${order.number} has been cancelled. Reply here if you have a question.`;
    default:
      return "";
  }
}

// Sends the update on WhatsApp. Inside 24 hours of the customer's last
// message it is a normal message. After that WhatsApp only delivers an
// approved template, named in WHATSAPP_ORDER_TEMPLATE (see docs/whatsapp.md).
export async function sendOrderAlert(order: Order, alert: OrderAlert, settings: Settings) {
  const line = alertLine(alert, order, settings);
  if (!line || !order.phone) return { ok: false as const, error: "Nothing to send." };
  const to = waIdFromPhone(order.phone);
  const conversation = await getConversation(to);
  const open = Boolean(conversation?.lastInboundAt && Date.now() - Date.parse(conversation.lastInboundAt) < DAY);
  const name = order.customerName.split(" ")[0] || order.customerName;
  const template = process.env.WHATSAPP_ORDER_TEMPLATE;
  if (!open && !template) return { ok: false as const, error: "More than 24 hours since the customer wrote, and no order template is set up." };
  const text = open ? `${name}, ${line.charAt(0).toLowerCase()}${line.slice(1)}` : `Hello ${name}, an update on your ${settings.storeName} order ${order.number}: ${line}`;
  const sent = open ? await sendText(to, text) : await sendTemplate(to, template!, process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en", [name, order.number, line]);
  const at = new Date().toISOString();
  await addMessage({
    id: sent.ok ? sent.id : `failed-${crypto.randomUUID()}`,
    conversationId: to,
    author: "bot",
    kind: open ? "text" : "template",
    text,
    mediaId: "",
    mediaPath: "",
    mimeType: "",
    delivery: sent.ok ? "sent" : "failed",
    error: sent.ok ? "" : sent.error,
    staffEmail: "",
    createdAt: at,
  });
  await updateConversation(to, (current) => ({ ...current, name: current.name || order.customerName, lastMessageAt: at, lastPreview: text.slice(0, 140) }));
  return sent.ok ? { ok: true as const } : { ok: false as const, error: sent.error };
}
