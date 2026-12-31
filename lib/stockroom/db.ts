import "server-only";

import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import type { StoreRecord } from "@/lib/stockroom/logic";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const filePath = path.join(process.cwd(), "data", "stockroom.json");
let queue: Promise<unknown> = Promise.resolve();

/** One write at a time, so two clicks cannot both send the same bale. */
export function locked<T>(task: () => Promise<T>) {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

export async function readRecords(): Promise<StoreRecord[]> {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const rows: StoreRecord[] = [];
    // Supabase returns at most 1000 rows at a time.
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("store_records").select("doc").order("seq").range(from, from + 999);
      if (error) throw new Error(error.message);
      rows.push(...(data ?? []).map((row) => row.doc as StoreRecord));
      if (!data || data.length < 1000) return rows;
    }
  }
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as StoreRecord[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function addRecords(records: StoreRecord[]) {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    // One insert, so a payment and its write-offs are saved together or not at all.
    const { error } = await supabase.from("store_records").insert(records.map((r) => ({ id: r.id, type: r.type, doc: r })));
    if (error) throw new Error(error.message);
    return;
  }
  const all = [...(await readRecords()), ...records];
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(all, null, 1), "utf8");
}
