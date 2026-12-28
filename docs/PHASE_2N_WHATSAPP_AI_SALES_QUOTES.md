# Phase 2N — WhatsApp AI Sales Agent & Quote-to-Order Centre

## What is implemented

### WhatsApp AI sales agent
- Signed inbound webhook bridge from Sell Anything to Baza ERP remains the only cross-app data path; no shared database or credentials.
- Inbound WhatsApp text, image and audio messages are forwarded with Meta media IDs. ERP downloads media through the WhatsApp Cloud API.
- Image messages are passed to the configured AI provider (Anthropic/Gemini) with the conversation prompt.
- Voice notes are transcribed with OpenAI Whisper when `OPENAI_API_KEY` is configured. If transcription is unavailable, the conversation is marked for human follow-up.
- Uses the existing ERP AI provider configuration (`ANTHROPIC_API_KEY` or `GOOGLE_AI_API_KEY`).
- Replies in English, Sinhala or natural Sri Lankan Singlish where possible.
- The agent must not invent prices, discounts, gemstone identity, certificates, stock, metal purity, dimensions, delivery dates, warranties, payment status or order status.
- Conversation history is stored tenant-scoped in `WhatsAppSalesConversation`; up to 40 recent message entries are retained in the active record.
- Human handoff state is preserved; while a conversation is in handoff, the AI does not resume answering automatically.
- AI turn generation is capped at 30 recent customer messages per rolling hour per conversation. This is a conversational safeguard, not a full anti-spam/WABA rate-limiting system.

### Quote-to-order
- Adds tenant-scoped `JewelleryWhatsAppQuote` records linked to an approved `JewelleryCosting` and the existing manufacturing `Order`.
- The WhatsApp Sales Centre is available at `/whatsapp-sales` and linked from the Jewellery Product Pipeline.
- Owner/Admin/Accountant can issue a secure quote from an APPROVED costing, for an order still in `NEW_ORDER`.
- The customer receives a seven-day, unguessable review link. Only a SHA-256 hash of the token is stored.
- Customer can review the product, quantity, unit price and total and accept or decline.
- Customer acceptance is recorded separately from payment.
- An authorized staff member can confirm the accepted quote. This changes the linked existing Order from `NEW_ORDER` to `ORDER_CONFIRMED` and marks the quote `CONVERTED`.
- The order is the existing manufacturing-linked order. This phase does not create a new Order from a WhatsApp chat alone.

## Endpoints and pages
- Inbound integration: `POST /api/integrations/sell-anything/whatsapp-jewellery`
- Staff centre data: `GET /api/whatsapp-sales/centre`
- Issue and send quote: `POST /api/creative/product-pipeline/quotes`
- Customer quote review: `/jewellery-quote/[token]`
- Customer quote API: `GET/POST /api/public/jewellery-quote`
- Staff order confirmation: `POST /api/creative/product-pipeline/quotes/convert`
- Staff centre UI: `/whatsapp-sales`

## Configuration
ERP:
- Existing `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` for Meta Cloud API as applicable.
- `SELL_ANYTHING_WHATSAPP_SHARED_SECRET` and `SELL_ANYTHING_WHATSAPP_BUSINESS_ID` for signed inbound events.
- `SELL_ANYTHING_PUBLIC_URL` for the public AI consultant link.
- `ANTHROPIC_API_KEY` or `GOOGLE_AI_API_KEY` for AI replies.
- `OPENAI_API_KEY` for WhatsApp voice-note transcription.

Sell Anything:
- `BAZA_ERP_WHATSAPP_RECEIVER_URL` must point to the ERP inbound integration route.
- `BAZA_ERP_WHATSAPP_SHARED_SECRET` must match ERP's `SELL_ANYTHING_WHATSAPP_SHARED_SECRET`.
- Meta webhook must subscribe to `messages`; configure the Sell Anything webhook URL only if using this bridge as the Meta receiver.

## Important boundaries
- Business-initiated messages outside Meta's customer service window require approved WhatsApp templates and valid opt-in. This phase sends a plain text quotation only; template delivery for out-of-window messages is not implemented.
- No automated marketing broadcasts, scheduled follow-ups, payment links, payment gateway confirmation, refunds or automatic Sale creation.
- Quote acceptance is not proof of payment and does not release manufacturing. Staff must verify payment and continue the normal QC/manufacturing workflow.
- One quotation record per linked Order is supported in this phase. Re-quoting/revision/version history needs a follow-up enhancement.
- Conversation history currently has no configurable retention/erasure job; define retention and customer privacy controls before public production rollout.
- No schema or API changes allow an AI response to set prices or bypass approved costing.

## Verification status
- Prisma schema and migration are committed but have not been applied to a live database.
- TypeScript, Prisma validation/generation, lint, production build, endpoint tests, Meta webhook tests, AI provider tests and staging WhatsApp delivery have not been run in this session.
- No deployment has been performed.
