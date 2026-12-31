// Supabase signs in by email, so a plain username stands for an address on this
// domain. No mail is ever sent to it. A full email still works as typed.
export const STORE_DOMAIN = "store.crownhomelinen.com";

export function loginEmail(typed: string) {
  const name = typed.trim().toLowerCase();
  return name.includes("@") ? name : `${name}@${STORE_DOMAIN}`;
}
