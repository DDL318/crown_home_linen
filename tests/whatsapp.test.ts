// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { shopStatus } from "../lib/whatsapp/hours.ts";
import { displayPhone, waIdFromPhone } from "../lib/whatsapp/phone.ts";
import { catalogueText, conversationTurns } from "../lib/whatsapp/prompt.ts";
import { parseWebhook, verifySignature } from "../lib/whatsapp/webhook.ts";
import type { WaMessage } from "../lib/whatsapp/types.ts";

const hours = { openDays: "Mon,Tue,Wed,Thu,Fri,Sat", openFrom: "09:00", openTo: "17:00" };

// Colombo is UTC+5:30, so 10:00 there is 04:30 UTC.
test("the shop is open on a weekday morning in Colombo", () => {
  assert.equal(shopStatus(new Date("2026-10-21T04:30:00Z"), hours).open, true); // Wednesday 10:00
});

test("after closing, a person replies tomorrow", () => {
  const status = shopStatus(new Date("2026-10-21T12:00:00Z"), hours); // Wednesday 17:30
  assert.equal(status.open, false);
  assert.match(status.summary, /tomorrow from 9 am/);
});

test("on Sunday, a person replies on Monday", () => {
  const status = shopStatus(new Date("2026-10-25T06:00:00Z"), hours); // Sunday 11:30
  assert.equal(status.open, false);
  assert.match(status.summary, /tomorrow from 9 am/);
});

test("on Saturday evening, a person replies on Monday", () => {
  const status = shopStatus(new Date("2026-10-24T14:00:00Z"), hours); // Saturday 19:30
  assert.match(status.summary, /on Monday from 9 am/);
});

test("early morning on a work day says today", () => {
  assert.match(shopStatus(new Date("2026-10-21T01:00:00Z"), hours).summary, /today from 9 am/); // Wednesday 06:30
});

test("local numbers become WhatsApp ids", () => {
  assert.equal(waIdFromPhone("077 123 4567"), "94771234567");
  assert.equal(waIdFromPhone("+94 77 123 4567"), "94771234567");
  assert.equal(waIdFromPhone("771234567"), "94771234567");
  assert.equal(displayPhone("94771234567"), "+94 77 123 4567");
});

test("only Meta's signature is accepted", () => {
  const body = JSON.stringify({ hello: "crown" });
  const good = `sha256=${createHmac("sha256", "secret").update(body).digest("hex")}`;
  assert.equal(verifySignature(body, good, "secret"), true);
  assert.equal(verifySignature(body, good, "another"), false);
  assert.equal(verifySignature(`${body} `, good, "secret"), false);
  assert.equal(verifySignature(body, null, "secret"), false);
  assert.equal(verifySignature(body, "sha256=abc", "secret"), false);
});

test("webhooks are read into messages, phone replies, and ticks", () => {
  const parsed = parseWebhook({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: {
              contacts: [{ wa_id: "94771234567", profile: { name: "Nimal" } }],
              messages: [
                { from: "94771234567", id: "wamid.1", timestamp: "1761200000", type: "text", text: { body: "King size white?" } },
                { from: "94771234567", id: "wamid.2", timestamp: "1761200010", type: "image", image: { id: "media-1", mime_type: "image/jpeg", caption: "slip" } },
                { from: "94771234567", id: "wamid.3", timestamp: "1761200020", type: "reaction", reaction: { emoji: "👍" } },
              ],
              statuses: [{ id: "wamid.out", status: "failed", errors: [{ title: "Re-engagement", message: "More than 24 hours" }] }],
            },
          },
          {
            field: "smb_message_echoes",
            value: { message_echoes: [{ from: "94741754141", to: "94771234567", id: "wamid.echo", timestamp: "1761200030", type: "text", text: { body: "Yes, we have it." } }] },
          },
        ],
      },
    ],
  });
  assert.equal(parsed.incoming.length, 2);
  assert.deepEqual(
    { name: parsed.incoming[0].name, text: parsed.incoming[0].text, at: parsed.incoming[0].at },
    { name: "Nimal", text: "King size white?", at: "2025-10-23T06:13:20.000Z" },
  );
  assert.equal(parsed.incoming[1].kind, "image");
  assert.equal(parsed.incoming[1].mediaId, "media-1");
  assert.deepEqual(parsed.statuses, [{ id: "wamid.out", delivery: "failed", error: "More than 24 hours" }]);
  assert.deepEqual(parsed.echoes.map((echo) => [echo.to, echo.text]), [["94771234567", "Yes, we have it."]]);
});

test("junk webhooks are ignored, not thrown", () => {
  assert.deepEqual(parseWebhook(null), { incoming: [], echoes: [], statuses: [] });
  assert.deepEqual(parseWebhook({ entry: [{ changes: [{ field: "messages", value: { messages: [{ type: "text" }] } }] }] }).incoming, []);
});

function message(partial: Partial<WaMessage> & Pick<WaMessage, "author" | "text">): WaMessage {
  return {
    id: crypto.randomUUID(),
    conversationId: "94771234567",
    kind: "text",
    mediaId: "",
    mediaPath: "",
    mimeType: "",
    delivery: null,
    error: "",
    staffEmail: "",
    createdAt: "",
    ...partial,
  };
}

test("the chat becomes alternating turns that start with the customer", () => {
  const turns = conversationTurns([
    message({ author: "bot", text: "Order CHL-1102 is on the way." }),
    message({ author: "customer", text: "hi" }),
    message({ author: "customer", text: "do you have king size" }),
    message({ author: "bot", text: "Yes." }),
    message({ author: "staff_app", text: "White is in stock too." }),
    message({ author: "customer", text: "", kind: "image" }),
  ]);
  assert.deepEqual(turns, [
    { role: "user", content: "hi\ndo you have king size" },
    { role: "assistant", content: "Yes.\n(A person at Crown replied:) White is in stock too." },
    { role: "user", content: "[sent a photo]" },
  ]);
});

test("the catalogue lists only active pieces, with ids and availability", () => {
  const text = catalogueText({
    settings: { currency: "LKR" } as never,
    categories: [{ id: "c1", name: "Bed sheets" } as never],
    products: [
      {
        id: "p1",
        title: "Hotel sheet set",
        status: "active",
        sort: 1,
        categoryId: "c1",
        material: "Cotton",
        dimensions: "",
        care: "",
        shortDescription: "",
        description: "",
        variants: [
          { id: "v1", title: "King", price: 650000, available: true },
          { id: "v2", title: "Queen", price: 550000, available: false },
        ],
      } as never,
      { id: "p2", title: "Old towel", status: "draft", sort: 2, variants: [] } as never,
    ],
  });
  assert.match(text, /Hotel sheet set/);
  assert.match(text, /variant v1: King, LKR 6,500, available/);
  assert.match(text, /variant v2: Queen, LKR 5,500, NOT available now/);
  assert.doesNotMatch(text, /Old towel/);
});
