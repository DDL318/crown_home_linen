// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBook, paymentTotal, unpaid, type RecordBody, type StoreRecord } from "../lib/stockroom/logic.ts";
import { nextCode, packingLines, sizeName } from "../lib/stockroom/packing.ts";

let n = 0;
const rec = (body: RecordBody, id = `r${++n}`) => ({ ...body, id, at: "2027-01-01T00:00:00Z", by: "test" }) as StoreRecord;

const start = [
  rec({ type: "stitcher", data: { name: "Anne" } }),
  rec({ type: "bales", data: { shipment: "S1", size: "54x80 DOM DOM", pieces: 200, from: 1, to: 2 } }, "b"),
  rec({ type: "issue", data: { stitcher: "Anne", bales: ["S1#1"] } }, "job"),
];
const receive = rec({ type: "receive", data: { job: "job", lines: [{ size: "54x80 DOM DOM", good: 150, damaged: 4 }] } }, "recv");

test("counts what is still with the stitcher", () => {
  const short = rec({ type: "short", data: { job: "job", bale: "S1#1", pieces: 6, video: true } });
  const book = buildBook([...start, short, receive]);
  assert.equal(book.jobs[0].sizes[0].left, 40);
  assert.deepEqual(unpaid(book, "Anne").map((u) => u.pcs), [150]);
});

test("refuses impossible entries", () => {
  const bad: RecordBody[] = [
    { type: "issue", data: { stitcher: "Anne", bales: ["S1#1"] } },
    { type: "bales", data: { shipment: "S1", size: "x", pieces: 1, from: 2, to: 3 } },
    { type: "receive", data: { job: "job", lines: [{ size: "54x80 DOM DOM", good: 201, damaged: 0 }] } },
    { type: "short", data: { job: "job", bale: "S1#1", pieces: 2, video: false } },
    { type: "short", data: { job: "job", bale: "S1#2", pieces: 2, video: true } },
    { type: "advance", data: { stitcher: "Nobody", amount: 100 } },
  ];
  for (const body of bad) assert.throws(() => buildBook([...start, rec(body)]), body.type);
});

test("pays once, takes back advances and closes deducted pieces", () => {
  const data = {
    stitcher: "Anne",
    lines: [{ job: "job", size: "54x80 DOM DOM", pcs: 150, rate: 14 }],
    deductions: [{ job: "job", size: "54x80 DOM DOM", pcs: 2, price: 300 }],
    advance: 100,
  };
  assert.equal(paymentTotal(data), 1400);
  const paid = [
    ...start,
    receive,
    rec({ type: "advance", data: { stitcher: "Anne", amount: 500 } }),
    rec({ type: "writeoff", data: { job: "job", size: "54x80 DOM DOM", pcs: 2 } }, "pay-0"),
    rec({ type: "payment", data }, "pay"),
  ];
  const book = buildBook(paid);
  assert.equal(book.advances.Anne, 400);
  assert.equal(book.jobs[0].sizes[0].left, 44);
  assert.deepEqual(unpaid(book, "Anne"), []);
  assert.throws(() => buildBook([...paid, rec({ type: "payment", data })]));
  // What was paid for cannot be cancelled underneath the payment.
  assert.throws(() => buildBook([...paid, rec({ type: "cancel", data: { targets: ["recv"] } })]));
  const undone = buildBook([...paid, rec({ type: "cancel", data: { targets: ["pay", "pay-0"] } })]);
  assert.equal(undone.advances.Anne, 500);
  assert.equal(undone.jobs[0].sizes[0].left, 46);
});

test("reads store sheet lines and leaves gaps blank", () => {
  const [a, b, c] = packingLines(["Bale No:", 'Bale 1-5 Dom Dom 80x90" 40 pairs per bale 5 Bales', "43 to 47 – 54 x 80 – Rani – 80 Per Bale\t Total 5 Bales", "48 TO 52 – 54X80 – LIGHT TOTAL 5 BALES"]);
  assert.deepEqual(a, { from: "1", to: "5", design: "Dom Dom", size: "80x90", per: "40", bales: "5" });
  assert.deepEqual(b, { from: "43", to: "47", design: "Rani", size: "54x80", per: "80", bales: "5" });
  assert.equal(c.per, "");
  assert.equal(sizeName(a.size, a.design), "80x90 DOM DOM");
  assert.equal(nextCode("Arjun", ["ARJ-1", "ARJ-3", "KUM-9"]), "ARJ-4");
});
