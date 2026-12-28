# Phase 3B — Live Marketing Platform Connectors & Automated Data Synchronisation

## Included
- Tenant-scoped encrypted connection storage: `MarketingPlatformConnection`. Credential payloads use the existing AES-256-GCM tokenCrypto helper (AUTH_SECRET-derived key); plaintext credentials are never returned by the management API.
- Manager-only connection management API: `/api/customer-campaigns/connectors`. Supports connect/update, status listing and disconnect.
- Connector management workspace: `/customer-campaigns/connectors`, linked from the Growth Command Centre.
- Read-only provider sync worker: `POST /api/customer-campaigns/connectors/sync`. Supports authenticated manager-triggered sync for one tenant connection or bearer-secret scheduled sync across active connections.
- Provider adapters:
  - Meta Ads Insights: campaign/day spend, impressions, clicks, purchase conversions and purchase action value.
  - Google Ads: refreshes an OAuth refresh token and queries campaign/day cost, impressions, clicks, conversions, conversion value and customer currency.
  - Shopify Admin API: reads recent non-cancelled, financially relevant orders and imports current net order value by order/currency.
- Idempotent upsert of normalized records into Phase 3A `MarketingDataImport`; repeat sync updates the same provider record rather than duplicating it.
- `MarketingPlatformSyncRun` audit trail and per-connection last sync/error status.
- Growth dashboard now exposes connector count, connection state, last import and errors.

## Connection setup
- Meta Ads: ad account ID in `act_<digits>` form and an access token with `ads_read` permission.
- Google Ads: customer ID, OAuth refresh token, Google Ads developer token, and optional manager login customer ID. Server requires `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- Shopify: `*.myshopify.com` store domain, app client ID and app client secret. The Shopify app must be installed in the store's organisation and have the required order-read permission.
- Credentials are entered by a manager and encrypted before storage. This phase does not provide an OAuth consent screen or account-picker UX; Google refresh tokens are supplied by the operator. Meta uses an operator-supplied token.

## Scheduled synchronisation
- Configure `MARKETING_SYNC_CRON_SECRET`.
- Schedule POST requests to `/api/customer-campaigns/connectors/sync` with `Authorization: Bearer <MARKETING_SYNC_CRON_SECRET>`. Optional JSON body: `{"businessId":"<tenant-id>"}`. Without a business ID, the worker processes up to 50 connected/error connections across tenants.
- On-demand sync is available to managers from the connector workspace.
- The code does not install a hosting scheduler. Configure the schedule in the deployment platform or external cron service.

## Metric boundaries and limitations
- Meta purchase action mapping depends on the advertiser's event configuration and attribution settings. Meta action values are platform-attributed, not necessarily ERP cash or accounting revenue.
- Google Ads conversions/value are Google-attributed and may differ from Shopify and ERP transactions.
- Shopify import reads a recent order window (30 days) and current net order value; it does not import full refund events, taxes, shipping decomposition, COGS or payment settlement. Repeated sync updates existing order records.
- Shopify order revenue must not be added to POS revenue without a stable order identity reconciliation/deduplication process. Imported Shopify revenue and ad-platform attributed conversion value are different measures.
- Meta token refresh/rotation is not automated. Google refresh tokens are used to mint short-lived access tokens. Shopify uses the existing client-credentials flow.
- No direct OAuth setup UI, webhook-driven Shopify order ingestion, automatic backfill cursor, rate-limit retry queue, FX conversion, POS ledger reconciliation, campaign editing, budget changes or autonomous ad execution.
- Google Ads API version defaults to `v20` and can be overridden with `GOOGLE_ADS_API_VERSION`. Shopify API version defaults to `2026-10` and can be overridden with `SHOPIFY_ADMIN_API_VERSION`. Meta defaults to `v21.0` and can be overridden with `META_GRAPH_API_VERSION`. Confirm supported versions and required scopes in each provider account before enabling.
- Migration committed but unapplied. Prisma validation/generation, TypeScript, lint, build, provider sandbox, tenant-isolation, RBAC, idempotency, rate-limit and staging tests remain outstanding. No external account has been connected or synced in this development session.
