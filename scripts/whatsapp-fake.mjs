// Sends a pretend customer message to the local WhatsApp webhook, the way
// Meta would, so the assistant can be tried without a phone:
//
//   npm run dev:file
//   node scripts/whatsapp-fake.mjs "Do you have king size bedsheets?"
//   node scripts/whatsapp-fake.mjs --from 94770000000 --name Nimal "hi"
//   node scripts/whatsapp-fake.mjs --image "here is the slip"
//   node scripts/whatsapp-fake.mjs --echo "Yes, white is in stock."   (a reply typed on the hotline phone)
//
// Replies are not sent anywhere while WHATSAPP_TOKEN is empty. Read them in
// the house book under WhatsApp.
import { createHmac } from "node:crypto";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  const [, value] = args.splice(index, 2);
  return value;
};
const flag = (name) => {
  const index = args.indexOf(name);
  if (index < 0) return false;
  args.splice(index, 1);
  return true;
};

const url = option("--url", "http://localhost:3000/api/whatsapp");
const from = option("--from", "94771234567");
const name = option("--name", "Test customer");
const image = flag("--image");
const echo = flag("--echo");
const text = args.join(" ") || "Hello";
const id = `wamid.fake-${Date.now()}`;
const timestamp = String(Math.floor(Date.now() / 1000));

const change = echo
  ? { field: "smb_message_echoes", value: { message_echoes: [{ from: "94741754141", to: from, id, timestamp, type: "text", text: { body: text } }] } }
  : {
      field: "messages",
      value: {
        messaging_product: "whatsapp",
        contacts: [{ wa_id: from, profile: { name } }],
        messages: [
          image
            ? { from, id, timestamp, type: "image", image: { id: `fake-media-${Date.now()}`, mime_type: "image/jpeg", caption: text } }
            : { from, id, timestamp, type: "text", text: { body: text } },
        ],
      },
    };

const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "local", changes: [change] }] });
const headers = { "Content-Type": "application/json" };
if (process.env.WHATSAPP_APP_SECRET) {
  headers["X-Hub-Signature-256"] = `sha256=${createHmac("sha256", process.env.WHATSAPP_APP_SECRET).update(body).digest("hex")}`;
}

const response = await fetch(url, { method: "POST", headers, body });
console.log(response.status, await response.text());
