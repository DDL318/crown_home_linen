"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { saveStoreRecords, storeLogoutAction } from "@/app/actions/stockroom";
import { Arrive } from "@/components/stockroom/arrive";
import { Owner } from "@/components/stockroom/owner";
import { translate, type Lang } from "@/components/stockroom/strings";
import { Back, Big, Field, Table } from "@/components/stockroom/ui";
import { isTowel, type Bale, type Book, type Job, type RecordBody, type StoreRecord } from "@/lib/stockroom/logic";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo" });

const langListeners = new Set<() => void>();
function useLang() {
  const lang = useSyncExternalStore(
    (done) => {
      langListeners.add(done);
      return () => langListeners.delete(done);
    },
    () => (localStorage.getItem("storeLang") as Lang) || "en",
    () => "en" as Lang,
  );
  const setLang = (next: Lang) => {
    localStorage.setItem("storeLang", next);
    langListeners.forEach((done) => done());
  };
  return [lang, setLang] as const;
}

export type Save = (bodies: (RecordBody & { id?: string })[], then: () => void) => void;
type Screen = "home" | "send" | "recv" | "stock" | "shorts" | "arrive" | "owner";

export function StoreApp({ book, records, name, owner }: { book: Book; records: StoreRecord[]; name: string; owner: boolean }) {
  const router = useRouter();
  const [lang, setLang] = useLang();
  const [screen, setScreen] = useState<Screen>("home");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const t = (key: string) => translate(lang, key);
  const go = (next: Screen) => {
    setError("");
    setScreen(next);
  };

  const save: Save = (bodies, then) => {
    setError("");
    start(async () => {
      try {
        const result = await saveStoreRecords(bodies);
        if ("error" in result) {
          if (result.error === "signedOut") router.push("/store/login");
          setError(result.error ?? "failed");
          return;
        }
        router.refresh();
        then();
      } catch {
        setError("failed");
      }
    });
  };

  const props = { book, t, save, busy, home: () => go("home"), setError };

  return (
    <div lang={lang} className="min-h-screen text-lg">
      <header className="flex flex-wrap items-center gap-3 bg-navy px-5 py-3 text-white print:hidden">
        <button onClick={() => go("home")} className="mr-auto tracking-[0.14em]">
          CROWN STORE
        </button>
        {(["en", "ta", "si"] as const).map((l) => (
          <button key={l} onClick={() => setLang(l)} aria-pressed={l === lang} className={`border border-white/40 px-3 py-1 text-base ${l === lang ? "bg-white text-navy" : ""}`}>
            {{ en: "English", ta: "தமிழ்", si: "සිංහල" }[l]}
          </button>
        ))}
        <form action={storeLogoutAction}>
          <button className="border border-white/40 px-3 py-1 text-base">
            {name} · {t("out")}
          </button>
        </form>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-6 pb-24">
        {error ? (
          <p role="alert" className="mb-4 border-2 border-danger p-3 font-semibold text-danger">
            {t(error)}
          </p>
        ) : null}
        {screen === "home" ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Big icon="📤" label={t("send")} onClick={() => go("send")} />
            <Big icon="📥" label={t("recv")} onClick={() => go("recv")} />
            <Big icon="📦" label={t("store")} onClick={() => go("stock")} />
            <Big icon="⚠" label={t("shorts")} onClick={() => go("shorts")} />
            <Big icon="🚚" label={t("arrive")} onClick={() => go("arrive")} />
            {owner ? <Big icon="💰" label="OWNER: PAYMENT & SETUP" onClick={() => go("owner")} /> : null}
          </div>
        ) : null}
        {screen === "send" ? <Send {...props} name={name} /> : null}
        {screen === "recv" ? <Receive {...props} /> : null}
        {screen === "stock" ? <Stock {...props} records={records} /> : null}
        {screen === "shorts" ? <Shorts {...props} /> : null}
        {screen === "arrive" ? <Arrive {...props} /> : null}
        {screen === "owner" && owner ? <Owner {...props} records={records} /> : null}
      </main>
    </div>
  );
}

export type ScreenProps = { book: Book; t: (key: string) => string; save: Save; busy: boolean; home: () => void; setError: (key: string) => void };

const amount = (t: ScreenProps["t"], pieces: number, size: string) =>
  isTowel(size) ? `${pieces} ${t("pieces")}` : `${pieces / 2} ${t("pairs")} (${pieces} ${t("pieces")})`;

/** A bale as it is marked on the floor: shipment code, then number. */
const mark = (id: string) => id.replace("#", " / ");

/** Oldest shipment first, then by size. */
const byShipment = (bales: Bale[]) => {
  const groups = new Map<string, Bale[]>();
  for (const bale of [...bales].sort((a, b) => a.arrived.localeCompare(b.arrived) || a.shipment.localeCompare(b.shipment) || a.size.localeCompare(b.size) || a.no - b.no)) {
    const key = `${bale.shipment} (${day(bale.arrived)}) · ${bale.size}`;
    groups.set(key, [...(groups.get(key) ?? []), bale]);
  }
  return [...groups];
};

function Stitchers({ book, t, pick }: { book: Book; t: ScreenProps["t"]; pick: (name: string) => void }) {
  return (
    <>
      <h1 className="mb-4 font-serif text-3xl">{t("whichT")}</h1>
      {book.stitchers.length ? null : <p>{t("none")}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {book.stitchers.map((s) => (
          <Big key={s} icon="👤" label={s} onClick={() => pick(s)} />
        ))}
      </div>
    </>
  );
}

function Round({ on, children, onClick }: { on: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={`h-16 w-16 rounded-full border-2 border-navy font-bold ${on ? "bg-navy text-white" : "bg-white"}`}>
      {children}
    </button>
  );
}

function Send({ book, t, save, busy, home, name }: ScreenProps & { name: string }) {
  const [stitcher, setStitcher] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [step, setStep] = useState<"who" | "bales" | "check" | "slip">("who");
  const [id] = useState(() => crypto.randomUUID());
  const chosen = book.bales.filter((b) => picked.includes(b.id));
  const total = chosen.reduce((a, b) => a + b.pieces, 0);

  if (step === "who")
    return (
      <>
        <Stitchers book={book} t={t} pick={(s) => (setStitcher(s), setStep("bales"))} />
        <Back label={t("back")} onClick={home} />
      </>
    );

  if (step === "bales") {
    const inStore = book.bales.filter((b) => !b.job);
    return (
      <>
        <h1 className="mb-4 font-serif text-3xl">{t("tap")}</h1>
        {inStore.length ? null : <p>{t("empty")}</p>}
        {byShipment(inStore).map(([group, bales]) => (
          <section key={group} className="mb-5">
            <h2 className="mb-2 font-semibold">{group}</h2>
            <div className="flex flex-wrap gap-3">
              {bales.map((b) => (
                <Round key={b.id} on={picked.includes(b.id)} onClick={() => setPicked(picked.includes(b.id) ? picked.filter((p) => p !== b.id) : [...picked, b.id])}>
                  {b.no}
                </Round>
              ))}
            </div>
          </section>
        ))}
        <Back label={t("back")} onClick={() => (setPicked([]), setStep("who"))}>
          <strong>
            {picked.length} {t("chosen")}
          </strong>
          <button className="btn-ink" disabled={!picked.length} onClick={() => setStep("check")}>
            {t("next")}
          </button>
        </Back>
      </>
    );
  }

  const job = book.jobs.find((j) => j.id === id);
  const rows = [
    [t("tailor"), stitcher],
    [t("date"), day(job?.at ?? new Date().toISOString())],
    ...chosen.map((b) => [`${t("bales")} ${mark(b.id)}`, `${b.size} — ${amount(t, b.pieces, b.size)}`]),
    [t("sent"), amount(t, total, chosen.some((b) => isTowel(b.size)) ? "TOWEL" : "")],
    [t("by"), name],
  ];

  if (step === "check")
    return (
      <>
        <h1 className="mb-4 font-serif text-3xl">{t("check")}</h1>
        <Table rows={rows} />
        <Back label={t("back")} onClick={() => setStep("bales")}>
          <button className="btn-ink" disabled={busy} onClick={() => save([{ type: "issue", id, data: { stitcher, bales: picked } }], () => setStep("slip"))}>
            ✔ {t("yes")}
          </button>
        </Back>
      </>
    );

  return (
    <>
      <p className="mb-4 text-center text-3xl">
        ✔ {t("saved")} {job ? `— #${job.no}` : ""}
      </p>
      <Table rows={rows} />
      <p className="mt-12">{t("sign")}: ______________________</p>
      <Back label={t("home")} onClick={home}>
        <button className="btn-ink" onClick={() => window.print()}>
          🖨 {t("print")}
        </button>
      </Back>
    </>
  );
}

function Receive({ book, t, save, busy, home, setError }: ScreenProps) {
  const [stitcher, setStitcher] = useState("");
  const [jobId, setJobId] = useState("");
  const [mode, setMode] = useState<"count" | "check" | "short" | "done">("count");
  const [vals, setVals] = useState<Record<string, string>>({});
  const [bale, setBale] = useState("");
  const [missing, setMissing] = useState("");
  const [video, setVideo] = useState(false);
  const [id, setId] = useState(() => crypto.randomUUID());
  const open = (j: Job) => j.sizes.some((s) => s.left > 0);
  const job = book.jobs.find((j) => j.id === jobId);
  const reset = (next: string) => {
    setError("");
    setJobId(next);
    setMode("count");
    setVals({});
    setBale("");
    setMissing("");
    setVideo(false);
    setId(crypto.randomUUID());
  };

  if (mode === "done")
    return (
      <>
        <p className="text-center text-3xl">✔ {t("saved")}</p>
        <Back label={t("home")} onClick={home} />
      </>
    );

  if (!stitcher)
    return (
      <>
        <Stitchers book={book} t={t} pick={setStitcher} />
        <Back label={t("back")} onClick={home} />
      </>
    );

  if (!job) {
    const jobs = book.jobs.filter((j) => j.stitcher === stitcher && open(j));
    return (
      <>
        <h1 className="mb-4 font-serif text-3xl">
          {t("whichJ")} — {stitcher}
        </h1>
        {jobs.length ? null : <p>{t("none")}</p>}
        {jobs.map((j) => (
          <button key={j.id} onClick={() => reset(j.id)} className="mb-3 block w-full border border-line bg-white p-4 text-left">
            <strong>#{j.no}</strong> · {day(j.at)}
            <br />
            {t("bales")} {j.bales.map(mark).join(", ")}
            <br />
            <strong>{t("pending")}:</strong> {j.sizes.filter((s) => s.left).map((s) => `${s.size}: ${s.left}`).join(" · ")}
          </button>
        ))}
        <Back label={t("back")} onClick={() => setStitcher("")} />
      </>
    );
  }

  const lines = job.sizes.map((s) => ({ size: s.size, left: s.left, good: Number(vals[`good ${s.size}`] || 0), damaged: Number(vals[`bad ${s.size}`] || 0) }));

  if (mode === "short") {
    const chosen = book.bales.find((b) => b.id === bale);
    return (
      <>
        <h1 className="mb-4 font-serif text-3xl">{t("whichB")}</h1>
        <div className="flex flex-wrap gap-3">
          {job.bales.map((b) => (
            <Round key={b} on={b === bale} onClick={() => setBale(b)}>
              <span className="text-sm">{mark(b)}</span>
            </Round>
          ))}
        </div>
        {chosen ? (
          <p className="mt-3">
            {chosen.size} — {amount(t, chosen.pieces, chosen.size)}
          </p>
        ) : null}
        <Field label={t("miss")} type="number" value={missing} onChange={setMissing} />
        <label className="mt-4 flex items-center gap-3">
          <input type="checkbox" className="h-7 w-7" checked={video} onChange={(e) => setVideo(e.target.checked)} />
          {t("video")}
        </label>
        <Back label={t("back")} onClick={() => (setError(""), setMode("count"))}>
          <button className="btn-ink" disabled={busy || !bale} onClick={() => save([{ type: "short", id, data: { job: job.id, bale, pieces: Number(missing), video } }], () => setMode("done"))}>
            ✔ {t("yes")}
          </button>
        </Back>
      </>
    );
  }

  if (mode === "check")
    return (
      <>
        <h1 className="mb-4 font-serif text-3xl">{t("check")}</h1>
        <p className="mb-3">
          {t("tailor")}: <strong>{job.stitcher}</strong> · #{job.no}
        </p>
        <Table head={[t("size"), t("goodH"), t("badH"), t("pending")]} rows={lines.map((l) => [l.size, l.good, l.damaged, l.left - l.good - l.damaged])} />
        <Back label={t("back")} onClick={() => setMode("count")}>
          <button
            className="btn-ink"
            disabled={busy}
            onClick={() => save([{ type: "receive", id, data: { job: job.id, lines: lines.filter((l) => l.good + l.damaged).map(({ size, good, damaged }) => ({ size, good, damaged })) } }], () => setMode("done"))}
          >
            ✔ {t("yes")}
          </button>
        </Back>
      </>
    );

  const next = () => {
    if (lines.some((l) => !Number.isInteger(l.good) || !Number.isInteger(l.damaged) || l.good < 0 || l.damaged < 0) || !lines.some((l) => l.good + l.damaged)) return setError("number");
    if (lines.some((l) => l.good + l.damaged > l.left)) return setError("tooMany");
    setError("");
    setMode("check");
  };
  const box = (key: string, label: string, disabled: boolean) => (
    <input type="number" min={0} aria-label={label} disabled={disabled} value={vals[key] ?? ""} onChange={(e) => setVals({ ...vals, [key]: e.target.value })} className="field w-32 text-2xl font-bold" />
  );

  return (
    <>
      <h1 className="mb-4 font-serif text-3xl">
        #{job.no} — {job.stitcher}
      </h1>
      <Table
        head={[t("size"), t("sent"), t("got"), t("shortC"), t("pending"), t("goodH"), t("badH")]}
        rows={job.sizes.map((s) => [s.size, s.sent, s.good + s.damaged, s.short, <strong key="left">{s.left}</strong>, box(`good ${s.size}`, `${t("goodH")} ${s.size}`, !s.left), box(`bad ${s.size}`, `${t("badH")} ${s.size}`, !s.left)])}
      />
      <button className="btn-line mt-4" onClick={() => (setError(""), setMode("short"))}>
        ⚠ {t("shortB")}
      </button>
      <Back label={t("back")} onClick={() => reset("")}>
        <button className="btn-ink" onClick={next}>
          {t("next")}
        </button>
      </Back>
    </>
  );
}

function Stock({ book, t, home, records }: ScreenProps & { records: StoreRecord[] }) {
  const inStore = byShipment(book.bales.filter((b) => !b.job));
  const cancelled = new Set(records.flatMap((r) => (r.type === "cancel" ? r.data.targets : [])));
  const history = records
    .filter((r) => !cancelled.has(r.id))
    .flatMap((r) => {
      const job = r.type === "issue" || r.type === "receive" || r.type === "short" ? book.jobs.find((j) => j.id === (r.type === "issue" ? r.id : r.data.job)) : undefined;
      if (!job) return [];
      const what =
        r.type === "issue" ? `→ ${job.stitcher} #${job.no}` : r.type === "receive" ? `← ${job.stitcher} #${job.no}: ${r.data.lines.map((l) => `${l.size}: ${l.good}${l.damaged ? ` + ${l.damaged} ✗` : ""}`).join(", ")}` : `⚠ ${job.stitcher} #${job.no}: -${r.type === "short" ? r.data.pieces : ""}`;
      return [[day(r.at), r.by, what]];
    })
    .slice(-30)
    .reverse();

  return (
    <>
      <h1 className="mb-4 font-serif text-3xl">{t("store")}</h1>
      {inStore.length ? <Table head={[t("shipment"), t("count"), t("nums")]} rows={inStore.map(([group, bales]) => [group, bales.length, bales.map((b) => b.no).join(", ")])} /> : <p>{t("empty")}</p>}
      {history.length ? (
        <>
          <h2 className="mt-8 mb-2 font-semibold">{t("record")}</h2>
          <Table rows={history} />
        </>
      ) : null}
      <Back label={t("back")} onClick={home} />
    </>
  );
}

function Shorts({ book, t, save, busy, home }: ScreenProps) {
  return (
    <>
      <h1 className="mb-4 font-serif text-3xl">{t("shorts")}</h1>
      {book.shorts.length ? (
        <Table
          head={[t("date"), t("bales"), t("size"), t("pieces"), t("tailor"), t("sup")]}
          rows={book.shorts.map((s) => [
            day(s.at),
            s.bale.replace("#", " · "),
            s.size,
            s.pieces,
            book.jobs.find((j) => j.id === s.job)?.stitcher,
            s.reported ? (
              `✔ ${t("reported")}`
            ) : (
              <button key={s.id} className="btn-line print:hidden" disabled={busy} onClick={() => save([{ type: "reported", data: { short: s.id } }], () => {})}>
                {t("mark")}
              </button>
            ),
          ])}
        />
      ) : (
        <p>{t("noshort")}</p>
      )}
      <Back label={t("back")} onClick={home}>
        <button className="btn-ink" onClick={() => window.print()}>
          🖨 {t("print")}
        </button>
      </Back>
    </>
  );
}
