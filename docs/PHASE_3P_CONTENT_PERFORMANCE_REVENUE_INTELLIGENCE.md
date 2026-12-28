# Phase 3P — Content Performance Synchronisation, Cross-Platform Attribution & Revenue Intelligence

## Implemented
- New Creative Hub workspace: `/creative/content-revenue`.
- API: `/api/creative/content-revenue`.
- Reuses existing `MarketingPlatformConnection`, `MarketingPlatformSyncRun`, `MarketingDataImport`, `MarketingContentPerformanceSnapshot`, `MarketingRevenueReconciliation` and `MarketingAttributionCredit` models.
- Manager-only normalized metric batch ingestion for META, PINTEREST, YOUTUBE, TIKTOK and MANUAL data. Metrics are linked to an in-tenant SocialPost; idempotency uses provider + external reference + metric date. Duplicate external metric records are skipped.
- Manager-only revenue reconciliation to exact in-tenant POS Sale or Order IDs. Sale revenue is derived from ERP Sale total and amount paid from the ERP payment balance. Order value is explicitly treated as order value, not cash received.
- Orders already linked to a POS Sale must be reconciled through the Sale, preventing duplicate order/sale attribution.
- Attribution credits now optionally link to the SocialPost that received the credit. The schema change is delivered by migration `20261228440000_content_revenue_attribution_link`.
- Existing platform connection records and their last sync/error status are visible in the workspace.

## Important integration boundary
This phase provides a normalized, manager-authorized ingestion API for verified exports or an integration worker. It does NOT implement live OAuth token refresh, provider-specific Meta/Pinterest/YouTube/TikTok analytics API polling, webhooks, or a scheduled sync worker. Existing platform connection records are displayed but not treated as proof that live analytics synchronization is operational. No credentials are created or changed.

## Attribution and financial boundaries
- Manager-confirmed attribution links a chosen content post to an ERP Sale or Order; it is an auditable manual attribution decision, not algorithmically proven causal attribution.
- POS Sale total is transaction value; amount paid is displayed separately. For Orders, orderValue is not cash collected.
- No currency conversion, refunds/chargebacks, platform fees, tax adjustments or margin calculation is performed.
- Imported performance values are source-evidence dependent and must not be compared across mismatched reporting windows without normalisation.
- Existing attribution models are stored as labels; this phase does not calculate a multi-touch credit split. Each manager match credits the selected post with the verified transaction value for the chosen model.

## Activation
1. Apply migration `20261228440000_content_revenue_attribution_link`.
2. Regenerate Prisma Client and deploy.
3. Open Creative → Content Revenue Intelligence.
4. Import normalized platform metrics with verified provider exports or a separately deployed integration worker.
5. Match platform-referred transactions to exact ERP Sales/Orders and Social Posts with manager review.

## Verification
Migration committed but unapplied. No Prisma validation/generation, TypeScript, lint, build, automated tests, staging, live provider sync or real revenue reconciliation was executed. No live platform data was fetched.
