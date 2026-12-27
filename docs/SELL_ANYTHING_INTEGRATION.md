# Sell Anything integration bridge

## Current milestone: authenticated connectivity

Baza ERP exposes `POST /api/integrations/sell-anything/health` as a signed health-check endpoint. It verifies an HMAC-SHA256 signature over `timestamp.rawBody`, rejects timestamps older than five minutes, and returns only service/connectivity metadata. It does not read or write business records, create journal entries, or expose tenant data.

Configure on the Baza ERP VPS:

```env
SELL_ANYTHING_SHARED_SECRET=<same high-entropy secret configured in Sell Anything>
```

Generate a secret with `openssl rand -hex 32`. Keep it server-side only. Redeploy Baza ERP after setting it.

## Next event-sync milestone

The health check is deliberately separate from financial posting. Before financial events are enabled, implement a durable idempotent event inbox and explicitly map each Sell Anything event to the correct Baza ERP business, branch, system staff identity and chart-of-accounts codes. Only verified payment-provider settlement events may post income. Promotion requests, quotes, pending payments and wallet credits are not revenue.

Required future event envelope:
- `eventId`: immutable unique ID from Sell Anything
- `eventType`: versioned event name
- `occurredAt`: ISO-8601 timestamp
- `currency`: `LKR`
- `amountMinor`: integer amount in cents
- `sourceReference`: promotion/payment/refund reference
- `businessMappingKey`: explicitly configured ERP tenant mapping
- `payload`: minimum operational metadata; no customer phone, email, address or credentials

Use an idempotency key scoped to the ERP business. Verify HMAC and replay window before parsing or persisting. Store delivery outcome and retry safely. Journal entries must be balanced, immutable and reversible, with an accountant-approved account mapping. Do not infer the destination business from a seller-provided field.

## Safety gates

- No production data is transferred by the health-check endpoint.
- No database migration is required for this endpoint.
- Do not enable financial posting until the event inbox, tenant mapping, account mapping, reconciliation and duplicate-delivery tests are complete.
- Never commit the shared secret.
