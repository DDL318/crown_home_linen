// The store book: bales in, bales out to stitchers, pieces back, payments.
// Nothing is edited or deleted. Every action is a record; a mistake is undone
// by a "cancel" record. The state below is worked out from the records, so the
// same rules check a new record and rebuild the books.

export type Line = { job: string; size: string; pcs: number };

export type RecordBody =
  | { type: "stitcher"; data: { name: string } }
  | { type: "bales"; data: { shipment: string; supplier?: string; arrived?: string; file?: string; size: string; pieces: number; from: number; to: number } }
  | { type: "issue"; data: { stitcher: string; bales: string[] } }
  | { type: "receive"; data: { job: string; lines: { size: string; good: number; damaged: number }[] } }
  | { type: "short"; data: { job: string; bale: string; pieces: number; video: boolean } }
  | { type: "reported"; data: { short: string } }
  // Missing or spoiled pieces closed off at payment, so they are not owed twice.
  | { type: "writeoff"; data: Line }
  | { type: "rate"; data: { size: string; rate: number } }
  | { type: "advance"; data: { stitcher: string; amount: number } }
  | { type: "payment"; data: { stitcher: string; lines: (Line & { rate: number })[]; deductions: (Line & { price: number })[]; advance: number } }
  | { type: "cancel"; data: { targets: string[] } };

export type StoreRecord = RecordBody & { id: string; at: string; by: string };

/** Records that carry money. Only the owner reads or writes these. */
export const MONEY_TYPES = ["rate", "advance", "payment"];
/** Records the store keeper may add. */
export const KEEPER_TYPES = ["bales", "issue", "receive", "short", "reported"];

export type Bale = { id: string; shipment: string; supplier: string; arrived: string; no: number; size: string; pieces: number; job: string | null; record: string };
export type SizeCount = { size: string; sent: number; good: number; damaged: number; short: number; writtenOff: number; paid: number; left: number };
export type Job = { id: string; no: number; stitcher: string; at: string; by: string; bales: string[]; sizes: SizeCount[] };
export type Short = { id: string; job: string; bale: string; size: string; pieces: number; at: string; reported: boolean };

export type Book = {
  stitchers: string[];
  bales: Bale[];
  jobs: Job[];
  shorts: Short[];
  rates: Record<string, number>;
  /** Advances given and not yet taken back, per stitcher. */
  advances: Record<string, number>;
};

export const isTowel = (size: string) => size.toUpperCase().includes("TOWEL");

export class RuleError extends Error {}

function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RuleError(message);
}

const whole = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;
const money = (n: unknown) => Number.isFinite(n) && (n as number) >= 0;

export function buildBook(records: StoreRecord[]): Book {
  const cancelled = new Set(records.flatMap((r) => (r.type === "cancel" ? r.data.targets : [])));
  const book: Book = { stitchers: [], bales: [], jobs: [], shorts: [], rates: {}, advances: {} };
  let jobNo = 100;

  const jobOf = (id: string) => {
    const job = book.jobs.find((j) => j.id === id);
    need(job, "noJob");
    return job;
  };
  const sizeOf = (job: Job, size: string) => {
    const row = job.sizes.find((s) => s.size === size);
    need(row, "noSize");
    return row;
  };
  const baleOf = (id: string) => {
    const bale = book.bales.find((b) => b.id === id);
    need(bale, "noBale");
    return bale;
  };
  const take = (row: SizeCount, n: number) => {
    need(n <= row.left, "tooMany");
    row.left -= n;
  };

  for (const r of records) {
    if (r.type === "issue") jobNo += 1; // a cancelled job keeps its number
    if (r.type === "cancel" || cancelled.has(r.id)) continue;
    switch (r.type) {
      case "stitcher": {
        const name = r.data.name.trim();
        need(name, "name");
        need(!book.stitchers.some((s) => s.toLowerCase() === name.toLowerCase()), "nameTaken");
        book.stitchers.push(name);
        break;
      }
      case "bales": {
        const { shipment, size, pieces, from, to } = r.data;
        need(shipment.trim() && size.trim(), "fill");
        need(whole(pieces) && pieces > 0 && whole(from) && whole(to) && from > 0 && to >= from && to - from < 500, "number");
        for (let no = from; no <= to; no++) {
          const id = `${shipment.trim()}#${no}`;
          need(!book.bales.some((b) => b.id === id), "baleExists");
          book.bales.push({ id, shipment: shipment.trim(), supplier: r.data.supplier ?? "", arrived: r.data.arrived ?? r.at.slice(0, 10), no, size: size.trim(), pieces, job: null, record: r.id });
        }
        break;
      }
      case "issue": {
        need(book.stitchers.includes(r.data.stitcher), "name");
        need(r.data.bales.length, "fill");
        const job: Job = { id: r.id, no: jobNo, stitcher: r.data.stitcher, at: r.at, by: r.by, bales: r.data.bales, sizes: [] };
        for (const id of r.data.bales) {
          const bale = baleOf(id);
          need(!bale.job, "baleOut");
          bale.job = job.id;
          let row = job.sizes.find((s) => s.size === bale.size);
          if (!row) job.sizes.push((row = { size: bale.size, sent: 0, good: 0, damaged: 0, short: 0, writtenOff: 0, paid: 0, left: 0 }));
          row.sent += bale.pieces;
          row.left += bale.pieces;
        }
        book.jobs.push(job);
        break;
      }
      case "receive": {
        const job = jobOf(r.data.job);
        need(r.data.lines.some((l) => l.good + l.damaged > 0), "number");
        for (const line of r.data.lines) {
          need(whole(line.good) && whole(line.damaged), "number");
          const row = sizeOf(job, line.size);
          take(row, line.good + line.damaged);
          row.good += line.good;
          row.damaged += line.damaged;
        }
        break;
      }
      case "short": {
        const job = jobOf(r.data.job);
        const { bale: id, pieces } = r.data;
        need(r.data.video, "needVideo");
        need(job.bales.includes(id), "noBale");
        need(whole(pieces) && pieces > 0, "number");
        const bale = baleOf(id);
        const already = book.shorts.filter((s) => s.bale === id).reduce((a, s) => a + s.pieces, 0);
        need(pieces + already <= bale.pieces, "tooMany");
        const row = sizeOf(job, bale.size);
        take(row, pieces);
        row.short += pieces;
        book.shorts.push({ id: r.id, job: job.id, bale: id, size: bale.size, pieces, at: r.at, reported: false });
        break;
      }
      case "reported": {
        const short = book.shorts.find((s) => s.id === r.data.short);
        need(short, "noBale");
        short.reported = true;
        break;
      }
      case "writeoff": {
        const row = sizeOf(jobOf(r.data.job), r.data.size);
        need(whole(r.data.pcs) && r.data.pcs > 0, "number");
        take(row, r.data.pcs);
        row.writtenOff += r.data.pcs;
        break;
      }
      case "rate": {
        need(money(r.data.rate) && r.data.size.trim(), "number");
        book.rates[r.data.size] = r.data.rate;
        break;
      }
      case "advance": {
        need(book.stitchers.includes(r.data.stitcher), "name");
        need(money(r.data.amount) && r.data.amount > 0, "number");
        book.advances[r.data.stitcher] = (book.advances[r.data.stitcher] ?? 0) + r.data.amount;
        break;
      }
      case "payment": {
        const { stitcher, lines, deductions, advance } = r.data;
        for (const line of lines) {
          const job = jobOf(line.job);
          need(job.stitcher === stitcher, "name");
          const row = sizeOf(job, line.size);
          need(whole(line.pcs) && money(line.rate), "number");
          need(line.pcs + row.paid <= row.good, "tooMany");
          row.paid += line.pcs;
        }
        need(deductions.every((d) => whole(d.pcs) && money(d.price)), "number");
        need(money(advance) && advance <= (book.advances[stitcher] ?? 0), "advanceTooBig");
        need(paymentTotal(r.data) >= 0, "negative");
        book.advances[stitcher] = (book.advances[stitcher] ?? 0) - advance;
        break;
      }
    }
  }
  return book;
}

export function paymentTotal(p: { lines: { pcs: number; rate: number }[]; deductions: { pcs: number; price: number }[]; advance: number }) {
  const sum = p.lines.reduce((a, l) => a + l.pcs * l.rate, 0) - p.deductions.reduce((a, d) => a + d.pcs * d.price, 0) - p.advance;
  return Math.round(sum * 100) / 100;
}

/** What a stitcher has returned and not been paid for. */
export function unpaid(book: Book, stitcher: string) {
  return book.jobs
    .filter((j) => j.stitcher === stitcher)
    .flatMap((j) => j.sizes.filter((s) => s.good > s.paid).map((s) => ({ job: j.id, jobNo: j.no, size: s.size, pcs: s.good - s.paid })));
}
