import type { WaAttentionReason } from "@/lib/whatsapp/types";

export const reasonLabel: Record<WaAttentionReason, string> = {
  handoff: "Wants a person",
  slip: "Slip to check",
  order: "New order",
  lead: "Wholesale quote",
  voice: "Voice note",
  error: "Not answered",
};
