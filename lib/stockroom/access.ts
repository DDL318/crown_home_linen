import "server-only";

import { cookies } from "next/headers";
import { readSession, sessionCookieName } from "@/lib/session";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/** Who may use the store pages. Only the owner (role "admin") sees money. */
export async function getStoreSession(): Promise<{ name: string; owner: boolean } | null> {
  let role: string | undefined;
  let name = "";
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return null;
    const { data: profile } = await supabase.from("profiles").select("role, full_name, email").eq("id", data.user.id).maybeSingle();
    role = profile?.role;
    name = profile?.full_name || profile?.email || "";
  } else {
    const session = readSession((await cookies()).get(sessionCookieName())?.value);
    role = session?.role;
    name = session?.email ?? "";
  }
  if (role !== "admin" && role !== "staff" && role !== "store") return null;
  return { name: name.split("@")[0], owner: role === "admin" };
}
