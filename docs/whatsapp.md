# WhatsApp hotline

The hotline number (074 175 4141) is answered by an assistant built on Claude.
It knows the catalogue and prices, takes retail orders, sends the HNB details,
attaches payment slips to orders, collects hotel and wholesale requests, and
hands a chat to a person when it should. Everything appears in the house book
under **WhatsApp**, and on any phone or laptop at `crownhomelinen.com/admin`.

## What the assistant never does

- Give a discount or bargain.
- Quote a wholesale price.
- Say a payment is received. Only **Mark paid** on an order does that.
- Promise a delivery date or charge. Delivery is by lorry transport, and the
  customer pays the transport service when the parcel arrives.

## How a chat flows

1. A customer writes. The assistant answers in their language: English,
   Sinhala, or Tamil, in script or typed in English letters.
2. When it places an order, it sends the order number, the total, and the bank
   details. The order shows in **Orders** as "Awaiting".
3. When the customer sends the slip, the chat is flagged **Slip to check**, and
   the slip appears on the order. Check it against the bank, then press
   **Mark paid**. The customer is told on WhatsApp.
4. Changing an order to Packed, On the way, Delivered, or Cancelled sends the
   customer a WhatsApp update (untick the box on the order to skip it).
5. If anyone at Crown replies, from the hotline phone or the house book, the
   assistant stays quiet in that chat for 12 hours. **Let the assistant answer
   again** brings it back sooner.

Flags in the WhatsApp list: Wants a person, Slip to check, New order, Wholesale
quote, Not answered (the assistant failed; reply by hand). **Mark as handled**
clears one.

## Going live (once)

### 1. Move the number to the WhatsApp Business app

The hotline is on personal WhatsApp now. WhatsApp only allows automation on
business numbers.

1. On the hotline phone: WhatsApp > Settings > Chats > Chat backup > Back up.
2. Install **WhatsApp Business** from the Play Store or App Store and register
   074 175 4141. It offers to bring the chats across from the backup.

### 2. Verify Crown in Meta Business

At business.facebook.com > Settings > Security centre > Start verification.
Meta asks for the business registration certificate. It can take a few days,
so start early.

### 3. Connect the number to the Cloud API (coexistence)

1. At developers.facebook.com, create an app of type **Business** and add the
   **WhatsApp** product.
2. In WhatsApp > Getting started, add a phone number and choose the option to
   use a number that is already on the **WhatsApp Business app**. Scan the QR
   code from the app on the hotline phone. Staff keep replying from the phone
   as before.
3. Create a **System user** in Business settings with full control of the app
   and the WhatsApp account, and generate a permanent token with
   `whatsapp_business_messaging` and `whatsapp_business_management`.
4. In the app's WhatsApp > Configuration > Webhook:
   - Callback URL: `https://crownhomelinen.com/api/whatsapp`
   - Verify token: any long random text (the same as `WHATSAPP_VERIFY_TOKEN`)
   - Subscribe to the fields **messages** and **smb_message_echoes**. The
     second one is how the site knows someone replied from the phone.

### 4. Run the database change

In Supabase > SQL editor, run `supabase/migrations/2026-10-23-whatsapp.sql`.
It adds the chat tables and a private bucket for slips.

### 5. Set the environment variables in Netlify

Site configuration > Environment variables, then redeploy:

| Variable | Where it comes from |
| --- | --- |
| `ANTHROPIC_API_KEY` | console.anthropic.com > API keys |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase > Project settings > API > service_role |
| `WHATSAPP_TOKEN` | The system user token from step 3 |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta app > WhatsApp > API setup (the number's id, not the phone number) |
| `WHATSAPP_APP_SECRET` | Meta app > App settings > Basic > App secret |
| `WHATSAPP_VERIFY_TOKEN` | The text you typed as the verify token |
| `WHATSAPP_ORDER_TEMPLATE` | `crown_order_update`, once Meta approves it (step 6) |

Keep the service role key and tokens secret. They never go in the code.

### 6. Fill in Settings

Under Settings > WhatsApp assistant, type the HNB account number. Until it is
there, the assistant hands every order to a person instead of sending bank
details. Check the hours (Mon to Sat, 09:00 to 18:00) and the delivery note.

### 7. Submit the order update template

WhatsApp only lets the business write first within 24 hours of the customer's
last message. Order updates after that need a template Meta has approved. In
WhatsApp Manager > Message templates, create:

- Name: `crown_order_update`, category **Utility**, language **English**
- Body: `Hello {{1}}, an update on your Crown order {{2}}: {{3}}`
- Sample: `Nimal` / `CHL-1102` / `Order CHL-1102 is with the lorry transport service.`

Until it is approved, updates are only sent to customers who wrote within the
last 24 hours. The order page says when one could not be sent.

## Trying it locally

```bash
npm run dev:file
```

```bash
node scripts/whatsapp-fake.mjs "Do you have king size bedsheets?"
```

With no `WHATSAPP_TOKEN` nothing is sent to WhatsApp: replies are saved and
shown in the house book. Put `ANTHROPIC_API_KEY` in `.env.local` to get real
answers; without it every chat is flagged "Not answered".

## Good to know

- The assistant uses Claude Opus 5.5 (`CROWN_BOT_MODEL` changes it), with
  Anthropic's automatic fallback model if a message is declined.
- Replies are written after Netlify has answered Meta. If a reply takes longer
  than Netlify lets a function run, the chat is left "Not answered" rather than
  getting a half reply. Watch for that flag in the first days.
- Voice notes are not transcribed. The assistant asks the customer to type, or
  hands the chat over.
- Photos and slips are copied into the private `whatsapp` bucket, because
  WhatsApp deletes its copy after a while.
