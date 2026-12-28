# Phase 3Q — Marketing Data Connectors, Scheduled Analytics Sync & Revenue Matching

## Delivered in this phase
- Extends existing per-brand encrypted `BrandSocialAccount` credentials and OAuth connections. It does not create a second OAuth credential store.
- Adds `src/lib/marketingAnalyticsSync.ts` to synchronize available Instagram, Facebook and YouTube content analytics.
- Instagram and Facebook use the connected brand account token and the platform post IDs already stored on published SocialPost records. The sync imports recent published posts with mapped external IDs.
- YouTube uses the existing refresh-token implementation and `syncYouTubeBrandAnalytics` service.
- Creates/updates the existing `MarketingPlatformConnection` records and records every attempt in `MarketingPlatformSyncRun`.
- Writes normalized provider metrics to `MarketingDataImport` with duplicate protection and to `MarketingContentPerformanceSnapshot` for content-level reporting.
- Adds protected cron endpoint `GET /api/cron/sync-marketing-analytics`. Authenticate using `Authorization: Bearer <CRON_TOKEN>` (query token remains supported for compatibility).
- Adds manager-triggered sync to `/api/creative/content-revenue` and a sync history panel in Creative → Content Revenue Intelligence.
- Keeps existing OAuth setup in Creative → Channels. Meta Facebook/Instagram and Google Business OAuth are already implemented; YouTube OAuth and encrypted token refresh are already present.

## Provider coverage and limits
- Meta Instagram/Facebook: syncs insights for published SocialPosts only when the corresponding Instagram media ID or Facebook post ID is stored. Unsupported metrics or permission gaps are reported as failed syncs. Meta API scopes, app review and token validity remain external prerequisites.
- YouTube: reuses existing channel analytics sync and token refresh. Its existing analytics snapshots remain in `YouTubeAnalyticsSnapshot`; this phase records run status in the unified sync history.
- Pinterest, TikTok and Google Business: existing connection/adaptation support is not the same as an analytics connector. Provider-specific analytics polling is not implemented in this phase.
- Shopify: the existing Shopify helper supports on-demand customer/product imports. Shopify order/refund webhook ingestion and order analytics synchronisation are not implemented in this phase.
- OAuth management reuses current Channels workflows. This phase does not add a new provider consent/revocation centre, automated Meta token refresh or new credentials.

## Scheduling and activation
1. Apply any pending migrations from prior phases, especially `20261228440000_content_revenue_attribution_link`; Phase 3Q adds no new schema migration.
2. Confirm `AUTH_SECRET`, `CRON_TOKEN`, Meta OAuth environment variables and Google/YouTube OAuth environment variables are set in the deployment.
3. Confirm the relevant brand accounts are connected under Creative → Channels and the required Meta app permissions are approved.
4. Invoke `GET /api/cron/sync-marketing-analytics` from a trusted scheduler with `Authorization: Bearer <CRON_TOKEN>`. Schedule at an appropriate cadence (for example daily); the repository does not install an external scheduler.
5. Managers can also select **Sync connected accounts now** in Creative → Content Revenue Intelligence.
6. Review each run's status and errors before relying on the imported metrics.

## Revenue matching
Phase 3P manager-reviewed Sale/Order reconciliation remains the verified revenue matching workflow. This phase does not automatically infer a customer identity or map a platform click to an ERP transaction. Order-to-Sale double-count prevention remains in place.

## Verification status
Files were re-fetched after commit. No external OAuth was executed, no platform API sync was run, and no credentials were accessed in this build. No Prisma validation, TypeScript checks, lint, build, automated tests, staging or production deployment were performed. Live sync depends on provider permissions, credentials, stored platform post IDs and external scheduler configuration.
