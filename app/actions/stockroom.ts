"use server";

import { randomUUID } from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getStoreSession } from "@/lib/stockroom/access";
import { addRecords, locked, readRecords } from "@/lib/stockroom/db";
import { loginEmail } from "@/lib/stockroom/username";
import { buildBook, KEEPER_TYPES, RuleError, type RecordBody, type StoreRecord } from "@/lib/stockroom/logic";
import { demoLogin, demoStoreLogin, sessionCookieName, signSession } from "@/lib/session";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/** Adds records after checking who is asking and that the books still add up. */
export async function saveStoreRecords(bodies: (RecordBody & { id?: string })[]) {
  const session = await getStoreSession();
  if (!session) return { error: "signedOut" };
  if (!session.owner && bodies.some((b) => !KEEPER_TYPES.includes(b.type))) return { error: "notAllowed" };

  return locked(async () => {
    const records = await readRecords();
    const at = new Date().toISOString();
    // The page sends an id with each record, so a repeated click saves once.
    const added = bodies
      .map((b) => ({ type: b.type, data: b.data, id: b.id || randomUUID(), at, by: session.name }) as StoreRecord)
      .filter((r) => !records.some((old) => old.id === r.id));
    try {
      buildBook([...records, ...added]);
    } catch (error) {
      if (error instanceof RuleError) return { error: error.message };
      return { error: "fill" };
    }
    if (added.length) await addRecords(added);
    return { ok: true as const };
  });
}

export async function storeLoginAction(formData: FormData) {
  const username = String(formData.get("username") || "").trim().toLowerCase();
  const email = loginEmail(username);
  const password = String(formData.get("password") || "");
  const failed = "/store/login?error=1";

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) redirect(failed);
    redirect("/store");
  }

  // The practice copy has two sign-ins: "owner" and "haasan".
  const match = [
    { name: "owner", login: demoLogin() },
    { name: "haasan", login: demoStoreLogin() },
  ].find(({ name, login }) => login && (username === name || email === login.email.toLowerCase()) && password === login.password)?.login;
  if (!match) redirect(failed);
  (await cookies()).set(sessionCookieName(), signSession(match.email, "role" in match ? "store" : "admin"), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  redirect("/store");
}

export async function storeLogoutAction() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  (await cookies()).delete(sessionCookieName());
  redirect("/store/login");
}
