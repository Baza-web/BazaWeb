# Phase 2M — WhatsApp Jewellery Sales & Approved Quotations

## Inbound enquiries
- Sell Anything exposes Meta webhook verification and signed inbound text forwarding.
- ERP receiver: `POST /api/integrations/sell-anything/whatsapp-jewellery`.
- Receiver verifies HMAC-SHA256 over the exact raw body and stores each event in the existing tenant-scoped `WhatsAppInboundOrder` review queue.
- Event IDs are prefixed `SA:` and are idempotent through the existing unique WhatsApp message ID.
- Inbound enquiries are not converted into sales, orders, quotations or manufacturing jobs automatically.

## Approved quotation delivery
- Endpoint: `POST /api/creative/product-pipeline/costing/whatsapp-quote`.
- Requires a signed-in Owner/Admin/Accountant and an APPROVED JewelleryCosting belonging to the current tenant.
- Customer phone must be E.164 format. Optional customer name and quote expiry are accepted.
- The WhatsApp message uses only the approved recommended retail unit price and quantity. Internal unit cost, margin, rate evidence and costing inputs are never included in the customer message.
- Only the approved costing can be quoted; DRAFT and SUPERSEDED records are rejected.
- Uses the ERP WhatsApp Cloud API server-side credentials (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, optional `WHATSAPP_GRAPH_API_VERSION`).
- The API returns the provider message ID when Meta accepts the message. This is delivery acceptance, not proof the customer read it.

## Required configuration
ERP:
- `SELL_ANYTHING_WHATSAPP_SHARED_SECRET` (same 32+ character secret as Sell Anything)
- `SELL_ANYTHING_WHATSAPP_BUSINESS_ID` (confirmed tenant ID)
- `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` for quote sending

Sell Anything:
- `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`
- `BAZA_ERP_WHATSAPP_RECEIVER_URL` set to the ERP receiver URL
- `BAZA_ERP_WHATSAPP_SHARED_SECRET` same secret as ERP
- Optional `WHATSAPP_AUTO_ACK=true`, default false

## Operational / compliance boundaries
- Meta webhook is inbound text only in this increment. Media, audio, buttons, template messages, delivery receipts, AI-generated conversational replies and multi-number tenant routing need follow-up work.
- Do not enable automatic acknowledgement until privacy wording and staff coverage are confirmed.
- Customer-initiated service-window messaging rules apply. Business-initiated/out-of-window messages require Meta-approved templates and valid opt-in; this simple text sender will be rejected by Meta when the conversation window/policy does not permit it.
- A quote is sent only after staff approval of the costing. The current endpoint is an API capability; a dedicated quotation review/send screen, quote acceptance capture, payment link, and order conversion workflow remain follow-up work.
- No AI-generated price, automatic discount, automatic payment, Sale/Order creation or manufacturing release.
- Keep the Sell Anything and ERP databases and deployment credentials separate.
- Configure Meta credentials and test on a Meta test number before production.

## Verification
- No Prisma schema migration is needed for this phase.
- Typecheck, lint, build, endpoint tests, Meta webhook signature tests, staging delivery and production configuration have not been run in this session.
