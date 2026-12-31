"use client";

import { useState } from "react";
import type { ScreenProps } from "@/components/stockroom/app";
import { Back, Field } from "@/components/stockroom/ui";
import { isTowel, type RecordBody } from "@/lib/stockroom/logic";
import { docxLines, nextCode, packingLines, sizeName, type PackLine } from "@/lib/stockroom/packing";

const blank: PackLine = { from: "", to: "", design: "", size: "", per: "", bales: "" };
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
const count = (value: string) => (/^\d+$/.test(value.trim()) && Number(value) > 0 ? Number(value) : 0);

export function Arrive({ book, t, save, busy, home }: ScreenProps) {
  const [supplier, setSupplier] = useState("");
  const [typedCode, setCode] = useState<string | null>(null);
  const [arrived, setArrived] = useState(today);
  const [lines, setLines] = useState<PackLine[]>([]);
  const [file, setFile] = useState("");
  const [fileError, setFileError] = useState("");
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<{ code: string; first: number; last: number } | null>(null);
  const [id, setId] = useState(() => crypto.randomUUID());

  const suppliers = [...new Set(book.bales.flatMap((b) => (b.supplier ? [b.supplier] : [])))].sort();
  const codes = [...new Set(book.bales.map((b) => b.shipment))];
  const code = (typedCode ?? nextCode(supplier, codes)).trim().toUpperCase();
  const used = codes.some((c) => c.toUpperCase() === code);

  const rows = lines.map((line) => {
    const from = count(line.from);
    const to = count(line.to);
    const size = sizeName(line.size, line.design);
    const n = from && to >= from && to - from < 500 ? to - from + 1 : 0;
    const pieces = count(line.per) * (isTowel(size) ? 1 : 2);
    return { line, from, to, size, n, pieces };
  });
  const numbers = rows.flatMap((r) => Array.from({ length: r.n }, (_, i) => r.from + i));
  const twice = [...new Set(numbers.filter((v, i) => numbers.indexOf(v) !== i))].sort((a, b) => a - b);
  const top = Math.max(0, ...numbers);
  const gaps = Array.from({ length: Math.min(top, 2000) }, (_, i) => i + 1).filter((v) => v >= Math.min(...numbers) && !numbers.includes(v));
  const complete = rows.every((r) => r.n && r.pieces && r.line.size.trim() && r.line.design.trim());
  const ready = Boolean(supplier.trim() && code && !code.includes("#") && arrived && rows.length && complete && !twice.length && !used);

  const edit = (i: number, key: keyof PackLine, value: string) => setLines(lines.map((l, k) => (k === i ? { ...l, [key]: value } : l)));
  const read = async (picked: File | undefined) => {
    if (!picked) return;
    setFileError("");
    setDone(null);
    try {
      const found = packingLines(await docxLines(await picked.arrayBuffer()));
      setLines(found);
      setFile(picked.name);
      setTried(false);
      if (!found.length) setFileError("noLines");
    } catch {
      setLines([]);
      setFileError("notWord");
    }
  };
  const submit = () => {
    setTried(true);
    if (!ready) return;
    const bodies: (RecordBody & { id: string })[] = rows.map((r, i) => ({
      type: "bales",
      id: `${id}-${i}`,
      data: { shipment: code, supplier: supplier.trim(), arrived, ...(file ? { file } : {}), size: r.size, pieces: r.pieces, from: r.from, to: r.to },
    }));
    save(bodies, () => {
      setDone({ code, first: Math.min(...numbers), last: top });
      setLines([]);
      setFile("");
      setSupplier("");
      setCode(null);
      setTried(false);
      setId(crypto.randomUUID());
    });
  };

  const box = (i: number, key: keyof PackLine, label: string, bad: boolean, width: string) => (
    <input
      aria-label={`${label} ${i + 1}`}
      aria-invalid={bad}
      inputMode={key === "design" || key === "size" ? "text" : "numeric"}
      value={lines[i][key]}
      onChange={(e) => edit(i, key, e.target.value)}
      className={`field ${width} ${bad ? "!border-2 !border-danger !bg-red-50" : ""}`}
    />
  );

  return (
    <>
      <h1 className="font-serif text-3xl">{t("arrive")}</h1>
      {done ? (
        <p role="status" className="mt-4 border-2 border-navy bg-white p-4 text-2xl font-bold">
          ✔ {t("saved")}. {t("writeCode")}: {done.code} / {done.first} … {done.code} / {done.last}
        </p>
      ) : null}
      <Field label={t("supplier")} value={supplier} onChange={(v) => (setSupplier(v), setDone(null))} list="suppliers" />
      <datalist id="suppliers">
        {suppliers.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <Field label={t("shipment")} value={typedCode ?? code} onChange={setCode} />
      {used ? <p className="mt-1 font-semibold text-danger">{t("codeUsed")}</p> : null}
      <Field label={t("arrived")} type="date" value={arrived} onChange={setArrived} />

      <label className="mt-6 block max-w-md">
        <span className="mb-1 block font-semibold">{t("upload")}</span>
        <input type="file" accept=".docx" className="field" onChange={(e) => (read(e.target.files?.[0]), (e.target.value = ""))} />
      </label>
      {fileError ? <p className="mt-2 font-semibold text-danger">{t(fileError)}</p> : null}

      {lines.length ? (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full border-collapse bg-white text-left text-base">
            <thead>
              <tr>
                {["from", "to", "design", "size", "perBale", "bales"].map((key) => (
                  <th key={key} className="border border-line px-2 py-2">
                    {t(key)}
                  </th>
                ))}
                <th className="border border-line" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="border border-line p-1">{box(i, "from", t("from"), !r.from, "w-20")}</td>
                  <td className="border border-line p-1">{box(i, "to", t("to"), !r.n, "w-20")}</td>
                  <td className="border border-line p-1">{box(i, "design", t("design"), !r.line.design.trim(), "min-w-36")}</td>
                  <td className="border border-line p-1">{box(i, "size", t("size"), !r.line.size.trim(), "w-28")}</td>
                  <td className="border border-line p-1">{box(i, "per", t("perBale"), !r.pieces, "w-24")}</td>
                  <td className="border border-line px-2">
                    <strong>{r.n || "?"}</strong>
                    {r.line.bales && Number(r.line.bales) !== r.n ? (
                      <span className="block text-danger">
                        {t("docSays")} {r.line.bales}
                      </span>
                    ) : null}
                  </td>
                  <td className="border border-line px-2">
                    <button aria-label={`${t("remove")} ${i + 1}`} className="px-2 text-2xl text-danger" onClick={() => setLines(lines.filter((_, k) => k !== i))}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <button className="btn-line mt-3" onClick={() => (setDone(null), setLines([...lines, blank]))}>
        + {t("addLine")}
      </button>

      {rows.length ? (
        <p className="mt-4 text-2xl font-bold">
          {t("total")}: {numbers.length} {t("bales")} · {rows.reduce((a, r) => a + r.n * r.pieces, 0)} {t("pieces")}
        </p>
      ) : null}
      {twice.length ? <p className="mt-2 font-semibold text-danger">{t("dupNums")}: {twice.slice(0, 20).join(", ")}</p> : null}
      {gaps.length ? <p className="mt-2 font-semibold text-danger">{t("missingNums")}: {gaps.slice(0, 20).join(", ")}</p> : null}
      {tried && !ready ? <p role="alert" className="mt-2 font-semibold text-danger">{t("fill")}</p> : null}

      <Back label={t("back")} onClick={home}>
        <button className="btn-ink" disabled={busy || !lines.length} onClick={submit}>
          ✔ {t("yes")}
        </button>
      </Back>
    </>
  );
}
