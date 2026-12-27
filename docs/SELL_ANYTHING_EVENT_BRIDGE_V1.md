# Sell Anything ↔ Baza ERP — Event Bridge Contract

Status: implementation specification; financial delivery remains disabled.

## Purpose
Transfer auditable marketplace business events into the correct Baza ERP tenant without mixing marketplace activity with Baza Boutique retail operations.

## Event envelope (v1)
```json
{
  "eventId": "immutable-uuid",
  "eventType": "promotion.payment_settled.v1",
  "occurredAt": "2026-12-27T12:00:00.000Z",
  "currency": "LKR",
  "amountMinor": 125000,
  "sourceReference": "provider-settlement-reference",
  "businessMappingKey": "sell-anything-marketplace",
  "payload": {
    "promotionId": "internal-reference",
    "listingId": "internal-reference",
    "sellerId": "internal-reference"
  }
}
```

## Allowed event types
- `promotion.payment_settled.v1`: verified payment-provider settlement only.
- `promotion.refunded.v1`: verified refund settlement only.
- `marketplace.commission_earned.v1`: commission recognized only after the underlying settlement and approved accounting policy.
- `wallet.credit_purchased.v1`: purchased credit settlement; liability treatment must be approved by the accountant before activation.

Never send customer phone numbers, email addresses, residential addresses, payment credentials, listing descriptions, or media.

## Delivery and security
- HTTPS only; HMAC-SHA256 over `timestamp.rawBody`.
- Reject malformed signatures, non-hex signatures, and timestamps outside a five-minute window.
- Unique idempotency key: `businessMappingKey + eventId`.
- Persist the raw minimum envelope, payload hash, received timestamp, status, attempt count, and safe error code.
- Duplicate delivery returns the original receipt and never creates a second journal.
- Retry transient failures with bounded exponential backoff; dead-letter after the configured retry ceiling.
- Never accept the destination tenant, business ID, staff ID, or ledger account IDs from seller-controlled payload fields.

## Accounting gates
- Map `businessMappingKey` to a Baza ERP Business ID through server-side configuration and explicit administrator approval.
- Map each event type to approved chart-of-account codes for that business.
- Resolve a system actor within that business; do not accept actor IDs from the event.
- Create balanced, immutable journal entries in one database transaction with the inbox receipt.
- Use integer minor units for transport; convert to decimal LKR only at the ledger boundary.
- Store external event ID/reference on the journal for reconciliation.
- Refunds reverse the original accounting treatment; they do not delete or edit posted journals.
- Pending payments, payment intents, promotion requests, quotes, and wallet balances are not revenue.

## Rollout stages
1. Connectivity health check (implemented separately).
2. Event inbox + idempotency receipt, no journal posting.
3. Admin mapping screen and dry-run validation.
4. Accountant-approved chart-of-account mappings.
5. Test settlements/refunds in sandbox and reconciliation.
6. Explicit production activation approval.

## Required test matrix
- valid signature; invalid signature; expired timestamp; malformed JSON.
- duplicate event ID; same event ID in a different business mapping.
- unsupported event type; invalid currency; negative/fractional minor units.
- unknown mapping; disabled mapping; missing account code; missing system actor.
- timeout/retry; permanent rejection; concurrent duplicate requests.
- balanced journal; refund reversal; reconciliation by external reference.
- tenant isolation: no event can write to a different business.
