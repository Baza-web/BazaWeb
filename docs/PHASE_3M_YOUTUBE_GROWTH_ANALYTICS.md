# Phase 3M — AI Autonomous YouTube Channel Growth, Analytics, Retention Intelligence & Content Optimisation Engine

## Implemented
- Requests the YouTube Analytics read-only OAuth scope: `https://www.googleapis.com/auth/yt-analytics.readonly`.
- Adds tenant- and brand-scoped daily channel analytics snapshots for the last 28 complete days.
- Adds rolling 28-day video performance snapshots with views, estimated minutes watched, average view duration, average view percentage, subscribers gained/lost, likes, comments and shares.
- Enriches video snapshots with YouTube Data API title, thumbnail, publication date and duration metadata.
- Separately queries impressions and impression click-through rate where YouTube makes those metrics available.
- Samples audience retention curves (audience watch ratio and relative retention performance) for up to ten most-viewed videos per sync to control API usage.
- Adds authenticated scheduled worker: `/api/cron/sync-youtube-analytics`.
- Adds brand-scoped growth dashboard at `/creative/youtube-growth`, linked from Creative Hub.
- Adds AI recommendations grounded in analytics evidence: retention, discovery, thumbnails, content, Shorts and conversion.
- Adds manager approval/rejection workflow. Recommendations never directly change titles, thumbnails, publishing schedules, budgets or videos.
- Adds duplicate-pending-batch protection and explicit sample/data availability handling.

## Data and API
- `YouTubeAnalyticsSnapshot`: daily channel totals (videoId `__CHANNEL__`) and rolling 28-day per-video performance rows, optional impressions/CTR and retention curve JSON.
- `YouTubeGrowthRecommendation`: evidence, priority, suggested action and manager decision.
- `GET /api/youtube/growth?brandId=...`: tenant-scoped dashboard data.
- `POST /api/youtube/growth`: generate recommendations or decide a pending recommendation.
- `GET /api/cron/sync-youtube-analytics?token=CRON_TOKEN`: scheduled channel sync.

## OAuth and activation
- Existing connected YouTube accounts must reconnect and grant the new read-only analytics scope. Existing upload-only consent does not silently grant Analytics access.
- In Google Cloud, enable YouTube Analytics API and YouTube Data API v3 for the same OAuth project. Register no new redirect URL; use the existing `/api/youtube/callback`.
- Schedule on the self-hosted app runtime:
  ```bash
  15 2 * * * curl -fsS 'https://operation.baza-boutique.com/api/cron/sync-youtube-analytics?token=YOUR_CRON_TOKEN' >/dev/null
  ```
- The worker uses a rolling 28-complete-day reporting window and one sync per connected brand per run. It samples retention for up to ten high-view videos per brand.

## Measurement boundaries
- Analytics are sourced from YouTube APIs; they are not proof of sales, profit, campaign incrementality or customer conversion.
- Channel daily totals and video 28-day totals use different aggregation grains; do not sum them together.
- Impressions and CTR can be unavailable for videos/date windows. Retention data is sampled and may be absent for low-volume/new videos.
- Recommendations are hypotheses and testable actions based on observed analytics, not guaranteed growth outcomes.
- No automatic public publishing, metadata edits, thumbnail replacement, comment replies or scheduling changes are performed.

## Verification status
- Schema and migration committed; migration not applied.
- No OAuth re-consent, API sync, live analytics read, AI recommendation generation or dashboard runtime test performed.
- Prisma validation/generation, TypeScript, lint, build, automated tests, RBAC/tenant-isolation tests and staging verification have not been run.
