import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { MAX_LINE_QUANTITY } from "@/lib/catalog";
import { formatMoney } from "@/lib/format";
import { statusLabel } from "@/lib/order-status";
import { DuplicateOrderError, createInquiry, createOrder, getStorefront, ordersForPhone, recordPaymentSlip } from "@/lib/repo";
import type { Order, Settings } from "@/lib/types";
import { sendText } from "@/lib/whatsapp/cloud";
import { colomboTime, shopStatus } from "@/lib/whatsapp/hours";
import { displayPhone } from "@/lib/whatsapp/phone";
import { conversationTurns, systemPrompt } from "@/lib/whatsapp/prompt";
import { addMessage, getConversation, listMessages, updateConversation } from "@/lib/whatsapp/store";
import type { WaAttentionReason, WaConversation, WaMessage } from "@/lib/whatsapp/types";

const MODEL = process.env.CROWN_BOT_MODEL || "claude-opus-5-5";
const HOUR = 60 * 60 * 1000;

let client: Anthropic | null = null;
function anthropic() {
  client ??= new Anthropic();
  return client;
}

export function botPaused(conversation: WaConversation, now = new Date()) {
  return Boolean(conversation.botPausedUntil && conversation.botPausedUntil > now.toISOString());
}

// WhatsApp only delivers a typed message within 24 hours of the customer's last one.
export function replyWindowOpen(conversation: WaConversation, now = new Date()) {
  return Boolean(conversation.lastInboundAt && now.getTime() - Date.parse(conversation.lastInboundAt) < 24 * HOUR);
}

export function bankDetails(settings: Settings) {
  if (!settings.bankAccountNumber.trim()) return "";
  return [
    `Bank: ${settings.bankName}${settings.bankBranch ? `, ${settings.bankBranch} branch` : ""}`,
    `Account name: ${settings.bankAccountName}`,
    `Account number: ${settings.bankAccountNumber}`,
  ].join("\n");
}

function paymentLabel(order: Order) {
  if (!order.payment) return "not recorded (ask a person)";
  return { awaiting: "awaiting payment", slip_received: "slip received, a person is checking it", paid: "paid" }[order.payment.status];
}

function orderSummary(order: Order, settings: Settings) {
  return {
    number: order.number,
    placed: order.createdAt.slice(0, 10),
    status: statusLabel(order.status),
    payment: paymentLabel(order),
    items: order.items.map((item) => `${item.quantity} x ${item.title}${item.variantTitle ? ` (${item.variantTitle})` : ""}`),
    total: formatMoney(order.subtotal, settings.currency),
    publicNote: order.publicNote || "",
  };
}

const tools: Anthropic.Beta.BetaTool[] = [
  {
    name: "find_orders",
    description: "Lists the orders placed with this customer's WhatsApp number, newest first, with status, payment status, items and total. Use for 'where is my order', for website orders sent here, and before recording a slip.",
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    strict: true,
  },
  {
    name: "create_order",
    description: "Places a retail order for this customer after they have clearly confirmed the items, quantities and total. Call it once per order. Returns the order number, total and bank details to send.",
    input_schema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              variantId: { type: "string", description: "A variant id from the catalogue." },
              quantity: { type: "integer" },
            },
            required: ["variantId", "quantity"],
            additionalProperties: false,
          },
        },
        customerName: { type: "string" },
        delivery: { type: "string", enum: ["lorry", "collect"], description: "lorry: lorry transport to the customer. collect: picked up at the shop." },
        address: { type: "string", description: "Delivery address, or empty when collecting." },
        city: { type: "string", description: "Delivery town, or empty when collecting." },
        notes: { type: "string", description: "Anything else the customer asked for, or empty." },
      },
      required: ["items", "customerName", "delivery", "address", "city", "notes"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "record_payment_slip",
    description: "Attaches the photo or document the customer just sent to one of their orders as a bank transfer slip, for a person to check. It does not mark anything paid.",
    input_schema: {
      type: "object",
      properties: { orderNumber: { type: "string", description: "The order number, e.g. CHL-1102." } },
      required: ["orderNumber"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "create_wholesale_lead",
    description: "Saves a wholesale or bulk quote request (hotel, guest house, shop, or large quantity) for a person to price. Ask for what you need first.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The person's name." },
        business: { type: "string", description: "Business name and type, and town, or empty." },
        details: { type: "string", description: "What they need: pieces, sizes, colours, quantities, when." },
      },
      required: ["name", "business", "details"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "hand_to_staff",
    description: "Passes the chat to a person at Crown and pauses the assistant in this chat. Use for complaints, returns, anything you cannot answer from the catalogue, or when the customer asks for a person.",
    input_schema: {
      type: "object",
      properties: {
        reason: { type: "string", description: "One line for staff: what the customer needs." },
      },
      required: ["reason"],
      additionalProperties: false,
    },
    strict: true,
  },
];

type TurnContext = {
  conversation: WaConversation;
  settings: Settings;
  snapshot: Awaited<ReturnType<typeof getStorefront>>;
  trigger: WaMessage;
  history: WaMessage[];
  flag: (reason: WaAttentionReason, note: string, pause?: boolean) => void;
};

async function runTool(name: string, input: Record<string, unknown>, context: TurnContext): Promise<string> {
  const { conversation, settings, snapshot } = context;
  const phone = displayPhone(conversation.id);
  switch (name) {
    case "find_orders": {
      const orders = await ordersForPhone(conversation.id);
      if (!orders.length) return "No orders found for this WhatsApp number. If they ordered with another number, hand the chat to a person.";
      const details = bankDetails(settings);
      return JSON.stringify({
        orders: orders.slice(0, 5).map((order) => orderSummary(order, settings)),
        bankDetails: details || "Not set. Say a person will send the account details, and call hand_to_staff.",
      });
    }
    case "create_order": {
      const lines = Array.isArray(input.items) ? (input.items as { variantId: string; quantity: number }[]) : [];
      const items = [];
      for (const line of lines) {
        const product = snapshot.products.find((item) => item.status === "active" && item.variants.some((variant) => variant.id === line.variantId));
        const variant = product?.variants.find((item) => item.id === line.variantId);
        if (!product || !variant) return `Error: ${line.variantId} is not in the catalogue. Check the variant id.`;
        if (!variant.available) return `Error: ${product.title} (${variant.title}) is not available now. Offer another size or colour.`;
        if (!Number.isInteger(line.quantity) || line.quantity < 1) return "Error: quantities must be whole numbers of 1 or more.";
        if (line.quantity > MAX_LINE_QUANTITY) return `Error: more than ${MAX_LINE_QUANTITY} of one size is a wholesale order. Use create_wholesale_lead.`;
        items.push({
          productId: product.id,
          slug: product.slug,
          title: product.title,
          variantId: variant.id,
          variantTitle: variant.title,
          sku: variant.sku,
          quantity: line.quantity,
          unitPrice: variant.price,
          imageUrl: variant.imageUrl || product.images[0]?.url || "",
        });
      }
      if (!items.length) return "Error: the order has no items.";
      const customerName = String(input.customerName || "").trim() || conversation.name;
      if (!customerName) return "Error: ask for the customer's name first.";
      const collect = input.delivery === "collect";
      const address = collect ? "Collect from the shop" : String(input.address || "").trim();
      const city = collect ? settings.city : String(input.city || "").trim();
      if (!collect && (address.length < 4 || city.length < 2)) return "Error: ask for the delivery address and town first.";
      const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
      let order: Order;
      try {
        order = await createOrder({
          // One order per customer message: a retry of the same turn finds the first.
          clientToken: `wa-${context.trigger.id}`,
          customerName,
          phone,
          email: "",
          address,
          city,
          notes: [collect ? "Collecting from the shop." : "Lorry transport. Customer pays the delivery charge on arrival.", String(input.notes || "").trim()].filter(Boolean).join(" "),
          staffNotes: "",
          publicNote: "",
          items,
          subtotal,
          status: "new",
          sourcePath: "whatsapp",
          channel: "whatsapp",
          payment: { status: "awaiting", slipMessageIds: [], confirmedBy: "", confirmedAt: null },
        });
      } catch (error) {
        if (error instanceof DuplicateOrderError) return "This order was already placed a moment ago. Call find_orders for its number.";
        throw error;
      }
      context.flag("order", `New order ${order.number}, ${formatMoney(order.subtotal, settings.currency)}, awaiting payment.`);
      const details = bankDetails(settings);
      return JSON.stringify({
        orderNumber: order.number,
        total: formatMoney(order.subtotal, settings.currency),
        bankDetails: details || "Not set. Say a person will send the account details shortly, and call hand_to_staff.",
        reminder: collect ? "They collect from the shop after payment is confirmed." : "The lorry delivery charge is paid to the transport service on arrival.",
      });
    }
    case "record_payment_slip": {
      const wanted = String(input.orderNumber || "").trim().toLowerCase();
      const order = (await ordersForPhone(conversation.id)).find((item) => item.number.toLowerCase() === wanted);
      if (!order) return "Error: that order is not on this WhatsApp number. Call find_orders, or hand the chat to a person.";
      const slip = [...context.history].reverse().find((message) => message.author === "customer" && (message.kind === "image" || message.kind === "document"));
      if (!slip) return "Error: no photo or document from the customer in this chat yet. Ask them to send the slip.";
      await recordPaymentSlip(order.id, slip.id);
      context.flag("slip", `Slip for ${order.number} (${formatMoney(order.subtotal, settings.currency)}). Check it and mark the order paid.`);
      return `Slip attached to ${order.number}. A person will check it and confirm. ${shopStatus(new Date(), settings).summary}`;
    }
    case "create_wholesale_lead": {
      const name = String(input.name || "").trim() || conversation.name || "WhatsApp customer";
      await createInquiry({
        type: "wholesale",
        name,
        phone,
        email: "",
        message: [String(input.business || "").trim(), String(input.details || "").trim()].filter(Boolean).join("\n\n"),
        productTitle: "",
        productSlug: "",
        pagePath: "whatsapp",
        clientToken: `wa-${context.trigger.id}-lead`,
      });
      context.flag("lead", `Wholesale request from ${name}. Send a quote.`);
      return `Saved for a person to price. ${shopStatus(new Date(), settings).summary}`;
    }
    case "hand_to_staff": {
      context.flag("handoff", String(input.reason || "The customer needs a person."), true);
      return `Handed over; you are paused in this chat. ${shopStatus(new Date(), settings).summary} Tell the customer this in one short message.`;
    }
    default:
      return `Error: there is no tool called ${name}.`;
  }
}

const UNFINISHED = "The assistant started a reply but did not finish. Answer this chat by hand.";

function isUnfinished(attention: WaConversation["attention"]) {
  return attention?.reason === "error" && attention.note === UNFINISHED;
}

// Short waits let a customer finish a burst of messages ("hi" / "do you have
// king size?" / "white") so they get one reply, not three.
const SETTLE_MS = 2500;

// Answers the latest customer message in a chat, unless a person has taken
// the chat over, the assistant is switched off, or a newer message arrived
// (that message's own run answers everything instead).
export async function answerConversation(conversationId: string, triggerId: string) {
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  const snapshot = await getStorefront();
  const settings = snapshot.settings;
  const conversation = await getConversation(conversationId);
  if (!conversation || !settings.botEnabled || botPaused(conversation)) return;
  const history = await listMessages(conversationId, 40);
  const latest = history[history.length - 1];
  if (!latest || latest.id !== triggerId || latest.author !== "customer") return;

  // Flag the chat before starting. If the host stops this run part way (a
  // function time limit), the flag stays and a person sees the chat waiting.
  // The next run that finishes puts back whatever was waiting before.
  const earlier = isUnfinished(conversation.attention) ? null : conversation.attention;
  if (!conversation.attention) {
    await updateConversation(conversationId, (current) => ({
      ...current,
      attention: current.attention ?? { reason: "error", note: UNFINISHED, at: new Date().toISOString() },
    }));
  }
  const settle = (current: WaConversation["attention"]) => (isUnfinished(current) ? earlier : current);

  let attention: WaConversation["attention"] = null;
  let pause = false;
  const context: TurnContext = {
    conversation,
    settings,
    snapshot,
    trigger: latest,
    history,
    flag: (reason, note, pauseBot) => {
      // A hand-over outranks a routine "new order" note.
      if (!attention || reason === "handoff") attention = { reason, note, at: new Date().toISOString() };
      if (pauseBot) pause = true;
    },
  };

  const now = new Date();
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...(conversationTurns(history) as Anthropic.Beta.BetaMessageParam[]),
    {
      role: "system",
      content: `It is ${colomboTime(now)} in Colombo. ${shopStatus(now, settings).summary} The customer's WhatsApp number is ${displayPhone(conversationId)}${conversation.name ? ` and their WhatsApp name is ${conversation.name}` : ""}.`,
    },
  ];

  let reply = "";
  try {
    for (let step = 0; step < 8; step += 1) {
      const response = await anthropic().beta.messages.create({
        model: MODEL,
        max_tokens: 8000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: [{ type: "text", text: systemPrompt(snapshot), cache_control: { type: "ephemeral" } }],
        tools,
        messages,
      });
      if (response.stop_reason === "refusal") {
        context.flag("handoff", "The assistant could not answer this message.", true);
        reply = `Thank you for your message. A person at ${settings.storeName} will reply to you. ${shopStatus(now, settings).summary}`;
        break;
      }
      messages.push({ role: "assistant", content: response.content });
      if (response.stop_reason === "pause_turn") continue;
      const calls = response.content.filter((block): block is Anthropic.Beta.BetaToolUseBlock => block.type === "tool_use");
      if (response.stop_reason !== "tool_use" || !calls.length) {
        reply = response.content
          .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === "text")
          .map((block) => block.text)
          .join("\n")
          .trim();
        break;
      }
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        try {
          const content = await runTool(call.name, call.input as Record<string, unknown>, context);
          results.push({ type: "tool_result", tool_use_id: call.id, content, is_error: content.startsWith("Error:") });
        } catch (error) {
          console.error("whatsapp tool failed", call.name, error);
          results.push({ type: "tool_result", tool_use_id: call.id, content: "Error: that did not work just now. Hand the chat to a person.", is_error: true });
        }
      }
      messages.push({ role: "user", content: results });
    }
  } catch (error) {
    console.error("whatsapp assistant failed", error);
    await updateConversation(conversationId, (current) => ({
      ...current,
      attention: { reason: "error", note: "The assistant could not reply. Answer this chat by hand.", at: new Date().toISOString() },
    }));
    return;
  }

  // A person may have replied, or the customer written again, while Claude was thinking.
  const fresh = await getConversation(conversationId);
  const after = await listMessages(conversationId, 1);
  if (!fresh || botPaused(fresh) || after[0]?.id !== triggerId) {
    await updateConversation(conversationId, (current) => ({ ...current, attention: attention ?? settle(current.attention) }));
    return;
  }

  let sentId = "";
  let sendError = "";
  if (reply) {
    const sent = await sendText(conversationId, reply);
    if (sent.ok) sentId = sent.id;
    else sendError = sent.error;
  }
  const at = new Date().toISOString();
  if (reply) {
    await addMessage({
      id: sentId || `failed-${crypto.randomUUID()}`,
      conversationId,
      author: "bot",
      kind: "text",
      text: reply,
      mediaId: "",
      mediaPath: "",
      mimeType: "",
      delivery: sentId ? "sent" : "failed",
      error: sendError,
      staffEmail: "",
      createdAt: at,
    });
  }
  if (sendError) attention = { reason: "error", note: `The reply did not send: ${sendError}`, at };
  await updateConversation(conversationId, (current) => ({
    ...current,
    lastMessageAt: reply ? at : current.lastMessageAt,
    lastPreview: reply ? reply.slice(0, 140) : current.lastPreview,
    attention: attention ?? settle(current.attention),
    botPausedUntil: pause ? new Date(Date.now() + 24 * HOUR).toISOString() : current.botPausedUntil,
  }));
}
