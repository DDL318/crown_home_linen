import type { Metadata } from "next";
import { storeLoginAction } from "@/app/actions/stockroom";
import { demoLogin, demoStoreLogin } from "@/lib/session";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Store sign in", robots: { index: false, follow: false } };

export default async function StoreLogin({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-16">
      <h1 className="font-serif text-4xl tracking-[0.12em]">CROWN STORE</h1>
      {error ? <p className="mt-6 text-danger">Wrong username or password.</p> : null}
      <form action={storeLoginAction} className="mt-8 space-y-4">
        <input name="username" required autoCapitalize="none" autoComplete="username" placeholder="Username" aria-label="Username" className="field" />
        <input name="password" type="password" required placeholder="Password" aria-label="Password" className="field" />
        <button className="btn-ink w-full" type="submit">
          Sign in
        </button>
      </form>
      {!isSupabaseConfigured()
        ? [
            ["owner", demoLogin()],
            ["haasan", demoStoreLogin()],
          ].map(([who, login]) =>
            typeof who === "string" && login && typeof login !== "string" && process.env.NODE_ENV !== "production" ? (
              <p key={who} className="mt-4 text-xs text-muted">
                Practice copy. Username: {who} / password: {login.password}
              </p>
            ) : null,
          )
        : null}
    </div>
  );
}
