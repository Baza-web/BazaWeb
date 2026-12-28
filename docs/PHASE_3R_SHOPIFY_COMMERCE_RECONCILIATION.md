# Phase 3R — Shopify Commerce Synchronisation, Order Attribution, Refund Intelligence & Profit Reconciliation

## Implemented
- Adds tenant- and brand-scoped `ShopifyCommerceOrder` records, storing Shopify order identifiers, customer contact hints, currency, subtotal, discount, tax, shipping, gross, refund and net totals, payment/fulfillment states and source payload.
- Adds `ShopifyWebhookEvent` idempotency and processing audit records, plus a `ShopifyCommerceRefund` ledger keyed by Shopify refund ID for retry-safe refund aggregation.
- Adds signed Shopify webhook receiver at `POST /api/webhooks/shopify`.
- Resolves the connected Shopify brand by normalized `x-shopify-shop-domain` and verifies `X-Shopify-Hmac-Sha256` against the connected Shopify app client secret before accepting the payload.
- Handles `orders/create`, `orders/updated`, `orders/paid`, `orders/cancelled` and `refunds/create`.
- Duplicate webhook deliveries are acknowledged; failed events can be retried using the same webhook ID. Unknown topics are recorded as ignored.
- Each order creates/updates a pending `MarketingRevenueReconciliation` record with source `SHOPIFY`. Refund events revise the pending net amount and mark the reconciliation `NEEDS_REVIEW`, including previously verified matches.
- Adds Shopify order, refund and net-value visibility to Creative → Content Revenue Intelligence.
- Adds manager-reviewed Shopify order → ERP POS Sale → content SocialPost matching. Match is permitted only for LKR orders where Shopify net order total and ERP Sale total agree within LKR 0.01. The manager explicitly selects the ERP Sale and content post. A match creates/updates the revenue reconciliation and attribution credit.
- Adds migration `20261228450000_shopify_commerce_webhook_sync`.

## Deliberate safety boundaries
- Webhooks import Shopify commerce records into a separate staging model; they do not automatically create ERP POS Sales, inventory movements, customer records or fulfilment orders.
- Customer email/name are stored as source hints. No automatic Customer identity merge/link is performed.
- Refunds received after a match flag the reconciliation for review. The manager must re-match against the corrected ERP sale record; the prior attribution is not silently treated as final.
- Non-LKR Shopify orders cannot be auto-compared to ERP Sales because the existing Sale model has no currency field. No FX is inferred.
- Net order value is not the same as amount collected or accounting revenue. Payment/financial status remains a separate Shopify field.
- Gross-profit calculation is not implemented because Shopify order payloads do not establish Baza's actual COGS, fulfilment cost, platform fees, taxes payable or refund accounting treatment. No profit figure is fabricated.
- The webhook receiver requires a connected Shopify account using the existing Creative → Channels credential format (Shop domain, Client ID, Client Secret). The client secret is used for Shopify webhook signature verification.

## Shopify setup
1. Apply migration `20261228450000_shopify_commerce_webhook_sync` and regenerate Prisma Client.
2. In the Shopify app configuration, enable the required Orders read access and configure webhook subscriptions for `orders/create`, `orders/updated`, `orders/paid`, `orders/cancelled` and `refunds/create`.
3. Set the webhook destination to `https://<your-deployed-host>/api/webhooks/shopify`.
4. Ensure the app's webhook signing secret is the same app client secret stored for that shop in Creative → Channels.
5. Send Shopify test webhooks and verify successful signature validation, event processing and duplicate handling.
6. Open Creative → Content Revenue Intelligence to review imported orders and reconcile a Shopify order to an ERP POS Sale and a content post.
7. Configure monitoring for failed webhook deliveries and review `ShopifyWebhookEvent` statuses.

## Verification status
Schema, migration, webhook route, API and UI changes are committed. No migration has been applied; Prisma Client has not been regenerated; no Shopify credentials, webhook subscriptions or test deliveries were used. No Prisma validation, TypeScript, lint, build, automated tests, staging or production deployment were performed. Do not activate live Shopify webhooks until the migration is applied and the signed test cases pass.
