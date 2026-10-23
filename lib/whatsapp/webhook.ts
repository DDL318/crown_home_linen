import { createHmac, timingSafeEqual } from "node:crypto";
import type { WaDelivery, WaKind } from "@/lib/whatsapp/types";

// Meta signs every webhook with the app secret. Anything unsigned, or signed
// with another secret, did not come from WhatsApp.
export function verifySignature(rawBody: string, header: string | null, appSecret: string) {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const given = Buffer.from(header.slice("sha256=".length), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type Incoming = {
  id: string;
  from: string;
  name: string;
  kind: WaKind;
  text: string;
  mediaId: string;
  mimeType: string;
  at: string;
};

// A message someone typed in the WhatsApp Business app on the hotline phone.
export type Echo = { id: string; to: string; kind: WaKind; text: string; at: string };

export type StatusUpdate = { id: string; delivery: WaDelivery; error: string };

type Json = Record<string, unknown>;

function obj(value: unknown): Json {
  return value && typeof value === "object" ? (value as Json) : {};
}

function list(value: unknown): Json[] {
  return Array.isArray(value) ? value.map(obj) : [];
}

function str(value: unknown) {
  return typeof value === "string" ? value : "";
}

function when(timestamp: unknown) {
  const seconds = Number(timestamp);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : new Date().toISOString();
}

// The text and kind of one message, whatever WhatsApp type it is.
function body(message: Json): { kind: WaKind; text: string; mediaId: string; mimeType: string } {
  const type = str(message.type);
  const media = obj(message[type]);
  switch (type) {
    case "text":
      return { kind: "text", text: str(obj(message.text).body), mediaId: "", mimeType: "" };
    case "image":
    case "sticker":
      return { kind: "image", text: str(media.caption), mediaId: str(media.id), mimeType: str(media.mime_type) };
    case "document":
      return { kind: "document", text: str(media.caption) || str(media.filename), mediaId: str(media.id), mimeType: str(media.mime_type) };
    case "audio":
    case "video":
      return { kind: type === "audio" ? "audio" : "other", text: str(media.caption), mediaId: str(media.id), mimeType: str(media.mime_type) };
    case "location": {
      const place = obj(message.location);
      const text = [str(place.name), str(place.address), `${place.latitude ?? ""},${place.longitude ?? ""}`].filter((part) => part && part !== ",").join(", ");
      return { kind: "location", text, mediaId: "", mimeType: "" };
    }
    case "interactive": {
      const reply = obj(obj(message.interactive).button_reply);
      const choice = obj(obj(message.interactive).list_reply);
      return { kind: "text", text: str(reply.title) || str(choice.title), mediaId: "", mimeType: "" };
    }
    case "button":
      return { kind: "text", text: str(obj(message.button).text), mediaId: "", mimeType: "" };
    case "reaction":
      return { kind: "other", text: str(obj(message.reaction).emoji), mediaId: "", mimeType: "" };
    default:
      return { kind: "other", text: "", mediaId: "", mimeType: "" };
  }
}

const deliveries: WaDelivery[] = ["sent", "delivered", "read", "failed"];

export function parseWebhook(payload: unknown) {
  const incoming: Incoming[] = [];
  const echoes: Echo[] = [];
  const statuses: StatusUpdate[] = [];
  for (const entry of list(obj(payload).entry)) {
    for (const change of list(entry.changes)) {
      const value = obj(change.value);
      if (str(change.field) === "messages") {
        const names = new Map(list(value.contacts).map((contact) => [str(contact.wa_id), str(obj(contact.profile).name)]));
        for (const message of list(value.messages)) {
          const from = str(message.from);
          if (!from || !str(message.id)) continue;
          // Reactions carry no question, so they are not worth a reply.
          if (str(message.type) === "reaction") continue;
          incoming.push({ id: str(message.id), from, name: names.get(from) || "", at: when(message.timestamp), ...body(message) });
        }
        for (const status of list(value.statuses)) {
          const delivery = str(status.status) as WaDelivery;
          if (!deliveries.includes(delivery)) continue;
          const error = list(status.errors)[0];
          statuses.push({ id: str(status.id), delivery, error: error ? str(error.message) || str(error.title) : "" });
        }
      }
      if (str(change.field) === "smb_message_echoes") {
        for (const message of list(value.message_echoes)) {
          if (!str(message.id) || !str(message.to)) continue;
          const { kind, text } = body(message);
          echoes.push({ id: str(message.id), to: str(message.to), kind, text, at: when(message.timestamp) });
        }
      }
    }
  }
  return { incoming, echoes, statuses };
}
