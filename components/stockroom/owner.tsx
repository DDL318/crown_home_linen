"use client";

import { useState } from "react";
import type { ScreenProps } from "@/components/stockroom/app";
import { Back, Big, Field, Table } from "@/components/stockroom/ui";
import { paymentTotal, unpaid, type StoreRecord } from "@/lib/stockroom/logic";

const rs = (n: number) => `Rs ${n.toLocaleString("en-LK")}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo" });
type Props = ScreenProps & { records: StoreRecord[] };

export function Owner(props: Props) {
  const [view, setView] = useState<"menu" | "pay" | "out" | "setup" | "undo">("menu");
  const back = () => setView("menu");
  if (view === "pay") return <Pay {...props} home={back} />;
  if (view === "out") return <Holding {...props} home={back} />;
  if (view === "setup") return <Setup {...props} home={back} />;
  if (view === "undo") return <Undo {...props} home={back} />;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Big icon="💰" label="Pay a tailor" onClick={() => setView("pay")} />
        <Big icon="⏳" label="What tailors are holding" onClick={() => setView("out")} />
        <Big icon="⚙" label="Tailors, rates, advances" onClick={() => setView("setup")} />
        <Big icon="↩" label="Cancel a mistake" onClick={() => setView("undo")} />
      </div>
      <Back label="BACK" onClick={props.home} />
    </>
  );
}

function Pick({ names, value, onChange }: { names: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <select aria-label="Tailor" className="field max-w-md" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose a tailor</option>
      {names.map((n) => (
        <option key={n}>{n}</option>
      ))}
    </select>
  );
}

function Pay(props: Props) {
  const [name, setName] = useState("");
  return (
    <>
      <h1 className="mb-4 font-serif text-3xl print:hidden">Pay a tailor</h1>
      <div className="print:hidden">
        <Pick names={props.book.stitchers} value={name} onChange={setName} />
      </div>
      {name ? <Sheet key={name} {...props} name={name} /> : <Back label="BACK" onClick={props.home} />}
    </>
  );
}

function Sheet({ book, name, save, busy, home, records }: Props & { name: string }) {
  const due = unpaid(book, name);
  const holding = book.jobs.filter((j) => j.stitcher === name).flatMap((j) => j.sizes.filter((s) => s.left > 0).map((s) => ({ key: `${j.id} ${s.size}`, job: j.id, no: j.no, size: s.size, left: s.left })));
  const owedBack = book.advances[name] ?? 0;
  const [rates, setRates] = useState<Record<string, string>>({});
  const [cut, setCut] = useState<Record<string, { pcs?: string; price?: string }>>({});
  const [advance, setAdvance] = useState("");
  const [id, setId] = useState(() => crypto.randomUUID());
  const rate = (size: string) => rates[size] ?? String(book.rates[size] ?? "");

  const lines = due.map((d) => ({ job: d.job, size: d.size, pcs: d.pcs, rate: Number(rate(d.size)) }));
  const deductions = holding
    .map((h) => ({ job: h.job, size: h.size, pcs: Number(cut[h.key]?.pcs || 0), price: Number(cut[h.key]?.price || 0), left: h.left }))
    .filter((d) => d.pcs > 0);
  const data = { stitcher: name, lines, deductions: deductions.map(({ job, size, pcs, price }) => ({ job, size, pcs, price })), advance: Number(advance || 0) };
  const total = paymentTotal(data);
  const problem =
    lines.some((l) => !rate(l.size))
      ? "Type the rate for every size."
      : deductions.some((d) => d.pcs > d.left)
        ? "You are deducting more pieces than the tailor holds."
        : deductions.some((d) => !d.price)
          ? "Type a price for each deducted piece."
          : data.advance > owedBack
            ? "That is more than the advance still owed."
            : total < 0
              ? "The deductions are more than the pay. Take less this time."
              : "";

  const pay = () => {
    if (!window.confirm(`Mark ${rs(total)} as paid to ${name}?`)) return;
    save(
      [...data.deductions.map(({ job, size, pcs }, i) => ({ type: "writeoff" as const, id: `${id}-${i}`, data: { job, size, pcs } })), { type: "payment", id, data }],
      () => {
        setCut({});
        setAdvance("");
        setId(crypto.randomUUID());
      },
    );
  };

  const small = (label: string, value: string, onChange: (v: string) => void) => (
    <input type="number" min={0} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="field w-28" />
  );
  const paid = records.filter((r) => r.type === "payment" && r.data.stitcher === name && !records.some((c) => c.type === "cancel" && c.data.targets.includes(r.id)));

  return (
    <>
      <h2 className="mt-5 mb-2 font-semibold">
        {name} · {day(new Date().toISOString())}
      </h2>
      {due.length ? (
        <Table
          head={["Job", "Size", "Pieces", "Rate (Rs)", "Amount"]}
          rows={due.map((d) => [`#${d.jobNo}`, d.size, d.pcs, small(`Rate ${d.size}`, rate(d.size), (v) => setRates({ ...rates, [d.size]: v })), rs(d.pcs * Number(rate(d.size)))])}
        />
      ) : (
        <p>No stitched pieces waiting to be paid.</p>
      )}
      {holding.length ? (
        <details className="mt-5">
          <summary className="cursor-pointer font-semibold">Deduct missing or spoiled pieces</summary>
          <Table
            head={["Job", "Size", "Still holding", "Deduct pieces", "Price each (Rs)"]}
            rows={holding.map((h) => [
              `#${h.no}`,
              h.size,
              h.left,
              small(`Deduct ${h.size}`, cut[h.key]?.pcs ?? "", (v) => setCut({ ...cut, [h.key]: { ...cut[h.key], pcs: v } })),
              small(`Price ${h.size}`, cut[h.key]?.price ?? "", (v) => setCut({ ...cut, [h.key]: { ...cut[h.key], price: v } })),
            ])}
          />
        </details>
      ) : null}
      {owedBack ? <Field label={`Take back from advance (still owed ${rs(owedBack)})`} type="number" value={advance} onChange={setAdvance} /> : null}
      <p className="mt-6 text-3xl font-bold">TO PAY: {rs(total)}</p>
      {problem ? <p className="mt-2 text-danger print:hidden">{problem}</p> : null}
      <Back label="BACK" onClick={home}>
        <button className="btn-line" onClick={() => window.print()}>
          🖨 PRINT
        </button>
        <button className="btn-ink" disabled={busy || Boolean(problem) || (!lines.length && !deductions.length)} onClick={pay}>
          ✔ MARK AS PAID
        </button>
      </Back>
      {paid.length ? (
        <div className="mt-8 print:hidden">
          <h2 className="mb-2 font-semibold">Paid before</h2>
          <Table rows={paid.reverse().map((r) => [day(r.at), r.type === "payment" ? rs(paymentTotal(r.data)) : ""])} />
        </div>
      ) : null}
    </>
  );
}

function Holding({ book, home }: Props) {
  const rows = book.jobs.flatMap((j) =>
    j.sizes.filter((s) => s.left > 0).map((s) => [j.stitcher, `#${j.no}`, day(j.at), `${Math.floor((Date.now() - Date.parse(j.at)) / 864e5)} days`, s.size, s.left]),
  );
  return (
    <>
      <h1 className="mb-4 font-serif text-3xl">What tailors are holding</h1>
      {rows.length ? <Table head={["Tailor", "Job", "Sent", "Out for", "Size", "Pieces"]} rows={rows} /> : <p>Nothing is out.</p>}
      <Back label="BACK" onClick={home} />
    </>
  );
}

function Setup({ book, save, busy, home }: Props) {
  const [tailor, setTailor] = useState("");
  const [size, setSize] = useState("");
  const [rate, setRate] = useState("");
  const [who, setWho] = useState("");
  const [amount, setAmount] = useState("");
  return (
    <>
      <h1 className="font-serif text-3xl">Tailors</h1>
      <p>{book.stitchers.join(", ") || "None yet."}</p>
      <Field label="New tailor's name" value={tailor} onChange={setTailor} />
      <button className="btn-ink mt-3" disabled={busy || !tailor.trim()} onClick={() => save([{ type: "stitcher", data: { name: tailor.trim() } }], () => setTailor(""))}>
        Add tailor
      </button>

      <h2 className="mt-10 font-serif text-3xl">Rates per piece</h2>
      <Field label="Size, for example 54x80 DOM DOM" value={size} onChange={setSize} list="rate-sizes" />
      <datalist id="rate-sizes">
        {Object.keys(book.rates).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <Field label="Rate (Rs)" type="number" value={rate} onChange={setRate} />
      <button className="btn-ink mt-3" disabled={busy || !size.trim() || !rate} onClick={() => save([{ type: "rate", data: { size: size.trim(), rate: Number(rate) } }], () => (setSize(""), setRate("")))}>
        Save rate
      </button>
      <details className="mt-3">
        <summary className="cursor-pointer">All rates</summary>
        <Table rows={Object.entries(book.rates).map(([s, r]) => [s, rs(r)])} />
      </details>

      <h2 className="mt-10 mb-3 font-serif text-3xl">Give an advance</h2>
      <Pick names={book.stitchers} value={who} onChange={setWho} />
      <Field label="Amount (Rs)" type="number" value={amount} onChange={setAmount} />
      <button className="btn-ink mt-3" disabled={busy || !who || !(Number(amount) > 0)} onClick={() => save([{ type: "advance", data: { stitcher: who, amount: Number(amount) } }], () => (setWho(""), setAmount("")))}>
        Save advance
      </button>
      <Table rows={Object.entries(book.advances).filter(([, a]) => a > 0).map(([n, a]) => [n, `${rs(a)} advance still owed`])} />
      <Back label="BACK" onClick={home} />
    </>
  );
}

function Undo({ book, records, save, busy, home }: Props) {
  const cancelled = new Set(records.flatMap((r) => (r.type === "cancel" ? r.data.targets : [])));
  const job = (id: string) => {
    const j = book.jobs.find((x) => x.id === id);
    return j ? `#${j.no} ${j.stitcher}` : "";
  };
  const describe = (r: StoreRecord) => {
    switch (r.type) {
      case "stitcher": return `Tailor added: ${r.data.name}`;
      case "bales": return `Bales ${r.data.from}–${r.data.to}, ${r.data.size}, ${r.data.shipment}`;
      case "issue": return `Sent: ${job(r.id)}`;
      case "receive": return `Received ${job(r.data.job)}: ${r.data.lines.map((l) => `${l.size} ${l.good}+${l.damaged}`).join(", ")}`;
      case "short": return `Short bale ${r.data.bale.replace("#", " · ")}: ${r.data.pieces}`;
      case "advance": return `Advance ${r.data.stitcher}: ${rs(r.data.amount)}`;
      case "payment": return `Paid ${r.data.stitcher}: ${rs(paymentTotal(r.data))}`;
      default: return "";
    }
  };
  // A payment and its write-offs share an id, so they are cancelled together.
  const targets = (r: StoreRecord) => (r.type === "payment" ? [r.id, ...records.filter((w) => w.type === "writeoff" && w.id.startsWith(`${r.id}-`)).map((w) => w.id)] : [r.id]);
  const rows = records
    .filter((r) => !cancelled.has(r.id) && describe(r))
    .slice(-40)
    .reverse()
    .map((r) => [
      day(r.at),
      r.by,
      describe(r),
      <button key={r.id} className="btn-line" disabled={busy} onClick={() => window.confirm(`Cancel "${describe(r)}"?`) && save([{ type: "cancel", data: { targets: targets(r) } }], () => {})}>
        Cancel
      </button>,
    ]);
  return (
    <>
      <h1 className="mb-2 font-serif text-3xl">Cancel a mistake</h1>
      <p className="mb-4">An entry that later entries depend on cannot be cancelled until those are cancelled first.</p>
      {rows.length ? <Table rows={rows} /> : <p>Nothing yet.</p>}
      <Back label="BACK" onClick={home} />
    </>
  );
}
