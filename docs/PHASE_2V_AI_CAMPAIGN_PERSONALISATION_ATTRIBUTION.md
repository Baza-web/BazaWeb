# Phase 2V — AI Personalisation, Campaign Performance & Revenue Attribution

## Implemented
- AI campaign copy drafting endpoint and dashboard at `/customer-campaigns/intelligence`.
- Supports English, Sinhala and Sri Lankan Singlish, with luxury, warm, friendly and minimal tones.
- Reuses configured Baza AI provider via the existing WhatsApp sales AI wrapper. If no provider is configured, draft generation returns a service-unavailable response.
- AI receives the campaign brief and aggregate purchase-category/tag signals from eligible audience members. It is instructed not to reveal individual purchase history or invent prices, discounts, stock, certifications, delivery promises, warranties or product facts.
- AI copy is stored separately from the campaign's approved message body. Staff explicitly applies the draft; it does not silently overwrite campaign copy.
- Adds CustomerCampaignConversion for manager-entered attribution to a specific eligible campaign recipient and an existing tenant-owned Order or POS Sale.
- Unique order/sale constraints prevent double attribution of the same transaction. Transaction must belong to the same customer as the selected campaign recipient.
- Performance dashboard reports eligible/suppressed audience, manually verified conversions, conversion-to-eligible ratio and attributed value grouped by currency.
- Manager permission is required for attribution.

## Measurement boundaries
- Attribution is explicit staff-entered evidence, not automatic click/last-touch tracking. It records the customer's confirmation or staff-verified campaign response basis.
- Amount and currency are entered by staff because the underlying Order and POS Sale records do not provide a consistent currency field.
- Attributed value is not automatically recognized accounting revenue, cash collected, profit, or causal/incremental campaign lift.
- Delivery, click, open, unsubscribe and message response metrics are not available because this phase does not send campaign messages or implement tracking pixels/links.
- Product interest signals are aggregated category/tag signals from eligible customers' recorded POS history; no individual purchase history is placed in the generated customer-facing message.

## Safety and integration boundaries
- AI output remains a draft; staff must verify every claim and approve campaign separately.
- No automated product recommendation based on live stock/price is generated. Category interests are guidance, not a promise of availability.
- No messages, broadcasts or schedules are executed. Phase 2U consent and approval controls remain in force.
- No cross-database access to Sell Anything or Shopify.

## Migration and verification
- Migration: `20261228240000_campaign_ai_attribution`.
- Migration is committed but not applied.
- Prisma validation/generation, TypeScript, lint, build, AI provider, RBAC, attribution integrity, tenant isolation and staging tests have not been run.
- No deployment or customer contact occurred.
