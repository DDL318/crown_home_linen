import { after, NextResponse } from "next/server";
import { answerConversation } from "@/lib/whatsapp/bot";
import { fetchMedia, markRead } from "@/lib/whatsapp/cloud";
import { addMessage, patchMessage, saveMedia, setDelivery, updateConversation } from "@/lib/whatsapp/store";
import { parseWebhook, verifySignature } from "@/lib/whatsapp/webhook";

// Meta's webhook for the hotline number. It must answer 200 quickly, so the
// reply is worked out after the response is sent.

const HOUR = 60 * 60 * 1000;

// Meta calls this once, when the webhook URL is saved in the app dashboard.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && params.get("hub.mode") === "subscribe" && params.get("hub.verify_token") === token) {
    return new Response(params.get("hub.challenge") || "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const raw = await request.text();
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (secret) {
    if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), secret)) {
      return NextResponse.json({ error: "Bad signature." }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    // Never take unsigned messages on the live site.
    return NextResponse.json({ error: "WHATSAPP_APP_SECRET is not set." }, { status: 503 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Not JSON." }, { status: 400 });
  }
  const { incoming, echoes, statuses } = parseWebhook(payload);

  for (const message of incoming) {
    const stored = await addMessage({
      id: message.id,
      conversationId: message.from,
      author: "customer",
      kind: message.kind,
      text: message.text,
      mediaId: message.mediaId,
      mediaPath: "",
      mimeType: message.mimeType,
      delivery: null,
      error: "",
      staffEmail: "",
      createdAt: message.at,
    });
    // Already stored: Meta is retrying a webhook we answered.
    if (!stored) continue;
    const preview = message.text || { image: "Photo", document: "Document", audio: "Voice note", location: "Location", template: "", text: "", other: "Message" }[message.kind];
    await updateConversation(message.from, (current) => ({
      ...current,
      name: message.name || current.name,
      lastInboundAt: message.at,
      lastMessageAt: message.at,
      lastPreview: preview.slice(0, 140),
    }));
    after(async () => {
      await markRead(message.id);
      if (message.mediaId) {
        const media = await fetchMedia(message.mediaId).catch(() => null);
        if (media) {
          const mediaPath = await saveMedia(message.id, media.data, media.mimeType);
          await patchMessage(message.id, { mediaPath, mimeType: media.mimeType });
        }
      }
      await answerConversation(message.from, message.id);
    });
  }

  // Someone replied from the WhatsApp Business app on the hotline phone. The
  // assistant steps back from that chat for 12 hours, or until it is resumed.
  for (const echo of echoes) {
    const stored = await addMessage({
      id: echo.id,
      conversationId: echo.to,
      author: "staff_app",
      kind: echo.kind,
      text: echo.text,
      mediaId: "",
      mediaPath: "",
      mimeType: "",
      delivery: "sent",
      error: "",
      staffEmail: "",
      createdAt: echo.at,
    });
    if (!stored) continue;
    await updateConversation(echo.to, (current) => ({
      ...current,
      lastMessageAt: echo.at,
      lastPreview: echo.text.slice(0, 140) || current.lastPreview,
      botPausedUntil: new Date(Date.now() + 12 * HOUR).toISOString(),
      // A slip still waits for someone to mark the order paid.
      attention: current.attention?.reason === "slip" ? current.attention : null,
    }));
  }

  for (const status of statuses) {
    await setDelivery(status.id, status.delivery, status.error).catch(() => undefined);
  }

  return NextResponse.json({ ok: true });
}
