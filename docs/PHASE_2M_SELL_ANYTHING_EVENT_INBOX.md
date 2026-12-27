# Phase 2M — Sell Anything ERP Event Inbox

## Implemented
- Prisma model `SellAnythingEventInbox`, tenant-linked to a Baza ERP Business.
- Unique constraint on `businessId + eventId` for idempotency.
- Statuses: RECEIVED, VALIDATED, REJECTED, PROCESSED.
- Indexed queue dimensions for business/status/received time, event type and source reference.
- Signed ingestion endpoint: `POST /api/integrations/sell-anything/events`.
- HMAC-SHA256 signature over `timestamp.rawBody`; five-minute replay window; constant-time signature comparison.
- Maximum body size 64 KiB.
- Strict event allowlist and LKR integer minor-unit validation.
- Server-side mapping key and ERP business slug; incoming payload cannot choose the destination business.
- Duplicate deliveries return the original receipt. Reusing an event ID with different content returns HTTP 409.
- Concurrent duplicate delivery is protected by the database unique constraint and a follow-up lookup.

## Configuration (ERP VPS)
```env
SELL_ANYTHING_SHARED_SECRET=<same secret configured on Sell Anything>
SELL_ANYTHING_BUSINESS_MAPPING_KEY=sell-anything-marketplace
SELL_ANYTHING_ERP_BUSINESS_SLUG=<pre-provisioned ERP business slug>
```

Do not set a real secret in source control. Configure these values in the ERP deployment environment.

## Activation gates
1. Generate Prisma client and review schema.
2. Back up the ERP database.
3. Review the SQL migration.
4. Apply migration in a staging database first; production migration requires explicit owner approval.
5. Provision and verify a dedicated Sell Anything ERP Business and slug.
6. Configure shared secret and mapping values.
7. Run signed-request, invalid-signature, replay, duplicate, conflict, invalid-envelope and tenant-isolation tests.

## Explicitly not enabled
- No journal entry creation.
- No financial event processing or retries.
- No account or staff mapping.
- No production database migration.
- No production deployment.
- No payment provider integration.

This phase is a durable receipt inbox only. Receipts remain `RECEIVED` until a separately reviewed validation/processing phase is implemented.
