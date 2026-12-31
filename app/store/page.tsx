import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StoreApp } from "@/components/stockroom/app";
import { getStoreSession } from "@/lib/stockroom/access";
import { readRecords } from "@/lib/stockroom/db";
import { buildBook, MONEY_TYPES } from "@/lib/stockroom/logic";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Store", robots: { index: false, follow: false } };

export default async function StorePage() {
  const session = await getStoreSession();
  if (!session) redirect("/store/login");

  let records;
  try {
    records = await readRecords();
  } catch (error) {
    return <p className="p-8">The store book could not be read: {(error as Error).message}. Has supabase/migrations/2026-12-31-store.sql been run?</p>;
  }
  // Money never reaches the store keeper's browser.
  const visible = session.owner ? records : records.filter((r) => !MONEY_TYPES.includes(r.type));

  return <StoreApp book={buildBook(visible)} records={visible} name={session.name} owner={session.owner} />;
}
