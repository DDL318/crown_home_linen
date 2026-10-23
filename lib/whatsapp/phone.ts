import { digitsOnly } from "../format.ts";

// WhatsApp ids are full international numbers with no plus: 94771234567.
// Orders keep the number as typed at checkout, often 077 123 4567, so a
// Sri Lankan local number gets the 94 country code.
export function waIdFromPhone(phone: string) {
  const digits = digitsOnly(phone);
  if (digits.length === 10 && digits.startsWith("0")) return `94${digits.slice(1)}`;
  if (digits.length === 9) return `94${digits}`;
  return digits;
}

export function displayPhone(waId: string) {
  return waId.startsWith("94") && waId.length === 11 ? `+94 ${waId.slice(2, 4)} ${waId.slice(4, 7)} ${waId.slice(7)}` : `+${waId}`;
}
