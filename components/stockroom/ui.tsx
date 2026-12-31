"use client";

export function Big({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="min-h-40 rounded-lg border-2 border-navy bg-white p-4 text-2xl font-bold hover:bg-ivory">
      <span className="mb-2 block text-5xl">{icon}</span>
      {label}
    </button>
  );
}

export function Back({ label, onClick, children }: { label: string; onClick: () => void; children?: React.ReactNode }) {
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-4 print:hidden">
      <button className="btn-line" onClick={onClick}>
        ← {label}
      </button>
      {children}
    </div>
  );
}

export function Field({ label, value, onChange, type = "text", list }: { label: string; value: string; onChange: (v: string) => void; type?: string; list?: string }) {
  return (
    <label className="mt-4 block max-w-md">
      <span className="mb-1 block font-semibold">{label}</span>
      <input className="field text-2xl" type={type} min={type === "number" ? 0 : undefined} list={list} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function Table({ head, rows }: { head?: React.ReactNode[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse bg-white text-left">
        {head ? (
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={i} className="border border-line px-3 py-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, k) => (
                <td key={k} className="border border-line px-3 py-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
