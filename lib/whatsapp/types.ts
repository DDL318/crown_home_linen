// Who wrote a message. Staff replies come from the WhatsApp Business app on
// the hotline phone (coexistence echoes) or from the house book.
export type WaAuthor = "customer" | "bot" | "staff_app" | "staff_web";

export type WaKind = "text" | "image" | "document" | "audio" | "location" | "template" | "other";

export type WaDelivery = "pending" | "sent" | "delivered" | "read" | "failed";

export type WaMessage = {
  // WhatsApp's own id (wamid...), or a local id for a message that failed to send.
  id: string;
  conversationId: string;
  author: WaAuthor;
  kind: WaKind;
  text: string;
  // For photos and documents: WhatsApp's media id, and where the copy is kept.
  mediaId: string;
  mediaPath: string;
  mimeType: string;
  delivery: WaDelivery | null;
  error: string;
  staffEmail: string;
  createdAt: string;
};

export type WaAttentionReason = "handoff" | "slip" | "order" | "lead" | "voice" | "error";

export type WaConversation = {
  // The customer's number, digits only, with the country code: 94771234567.
  id: string;
  name: string;
  // The last time the customer wrote. Free-form replies are only allowed
  // within 24 hours of it; after that WhatsApp needs an approved template.
  lastInboundAt: string | null;
  lastMessageAt: string;
  lastPreview: string;
  // The assistant stays quiet until then. A person replying sets it.
  botPausedUntil: string | null;
  // Why a person should look, or null when nothing is waiting.
  attention: { reason: WaAttentionReason; note: string; at: string } | null;
  createdAt: string;
};
