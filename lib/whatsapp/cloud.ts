import "server-only";

// WhatsApp Cloud API (Meta's Graph API). Without WHATSAPP_TOKEN and
// WHATSAPP_PHONE_NUMBER_ID nothing leaves the machine: sends are logged and
// stored with a "dry-" id, so the hotline can be tried out locally.

const graph = () => `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_VERSION || "v23.0"}`;

export function cloudConfigured() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

type SendResult = { ok: true; id: string } | { ok: false; error: string };

async function post(body: Record<string, unknown>): Promise<SendResult> {
  if (!cloudConfigured()) {
    console.info("[whatsapp dry run]", JSON.stringify(body));
    return { ok: true, id: `dry-${crypto.randomUUID()}` };
  }
  const response = await fetch(`${graph()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
  });
  const data = (await response.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
  if (!response.ok || !data.messages?.[0]?.id) {
    return { ok: false, error: data.error?.message || `WhatsApp refused the message (HTTP ${response.status}).` };
  }
  return { ok: true, id: data.messages[0].id };
}

export function sendText(to: string, text: string) {
  return post({ recipient_type: "individual", to, type: "text", text: { body: text.slice(0, 4096), preview_url: false } });
}

// Outside the 24-hour window WhatsApp only delivers templates Meta approved.
export function sendTemplate(to: string, name: string, language: string, params: string[]) {
  return post({
    to,
    type: "template",
    template: {
      name,
      language: { code: language },
      components: params.length ? [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] : [],
    },
  });
}

// Shows the customer blue ticks, so they know the message arrived.
export async function markRead(messageId: string) {
  if (!cloudConfigured() || messageId.startsWith("dry-")) return;
  await fetch(`${graph()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: messageId }),
  }).catch(() => undefined);
}

// Photos and documents arrive as an id. The file has to be fetched in two
// steps (the id gives a short-lived URL), both with the access token.
export async function fetchMedia(mediaId: string): Promise<{ data: ArrayBuffer; mimeType: string } | null> {
  if (!cloudConfigured()) return null;
  const headers = { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` };
  const meta = await fetch(`${graph()}/${mediaId}`, { headers });
  if (!meta.ok) return null;
  const { url, mime_type } = (await meta.json()) as { url?: string; mime_type?: string };
  if (!url) return null;
  const file = await fetch(url, { headers });
  if (!file.ok) return null;
  return { data: await file.arrayBuffer(), mimeType: mime_type || file.headers.get("content-type") || "application/octet-stream" };
}
