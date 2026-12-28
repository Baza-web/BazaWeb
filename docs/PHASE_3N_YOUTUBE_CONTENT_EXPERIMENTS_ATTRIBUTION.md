# Phase 3N — AI Autonomous Content Experimentation, YouTube A/B Testing & Cross-Platform Revenue Attribution

## Delivered in this phase
- Brand- and tenant-scoped experiment plans with a hypothesis, experiment type, primary metric, minimum run duration and 2–4 variants.
- AI-generated experiment ideas grounded in recent YouTube analytics and recent test history. Ideas are saved as editable drafts; a manager must review and start them.
- Draft variant editing for video IDs, title/treatment notes and HTTPS destination links before launch.
- Experiment types: title, thumbnail, opening hook, format, Shorts versus long-form and CTA.
- Variant metadata supports YouTube video IDs, treatment/title notes, thumbnail reference URLs and HTTPS destination URLs.
- Unique, opaque redirect tracking codes for each variant. The redirect endpoint counts aggregate clicks and forwards to the configured HTTPS destination.
- Variant-level latest YouTube Analytics snapshot retrieval for linked video IDs.
- Manager-controlled draft → running → completed lifecycle.
- Manager-only revenue attribution against exact ERP POS Sale or Order IDs. Amounts are read from the ERP record; the client cannot submit an arbitrary revenue amount.
- Duplicate transaction protection through unique Sale and Order attribution keys. Orders already linked to POS Sales must attribute the Sale instead, preventing double counting.
- Revenue uses the business `CURRENCY` setting (fallback LKR); no FX conversion is performed.
- Workspace at `/creative/youtube-experiments`, linked from Creative Hub.
- API at `/api/youtube/experiments`; tracked redirects at `/api/youtube/experiment-click/[code]`.

## Important platform boundary
YouTube's public APIs do not expose controls for the native YouTube Studio title/thumbnail experiment feature. This workspace manages the experiment plan, treatment metadata, variant links, observations and reporting. Staff must make any title/thumbnail/content changes manually in YouTube Studio. For a fair comparison, define one primary metric, change one variable at a time, keep audience/period conditions as consistent as possible, and do not declare a winner before the planned run duration and adequate sample are reached.

The current workspace does not randomise YouTube viewers or rotate thumbnails/titles automatically. When variants are separate video uploads, the API can display each video's latest available rolling analytics snapshot. Native Studio experiments remain managed in Studio.

## Attribution boundaries
- Redirect clicks are aggregate counters, not unique people, sessions or verified conversions. No cookie, fingerprint or personal profile is created by this redirect.
- Revenue attribution requires a manager to enter the exact Sale or Order ID and evidence note. The server verifies the transaction belongs to the same business and brand and derives its value from the ERP record.
- This is staff-verified descriptive attribution, not automatic cross-platform identity matching, last-click attribution, incrementality or proof that the content caused the sale.
- Orders linked to a POS sale are rejected for separate order attribution to avoid counting the same underlying transaction twice.
- The business uses a single configured currency; there is no FX normalization, gross-profit attribution or refunds/returns adjustment in this phase.
- Revenue is gross recorded transaction value, not necessarily collected cash or profit.

## Activation
1. Apply migration `20261228420000_youtube_content_experiments_attribution` and regenerate Prisma Client.
2. Deploy the updated app.
3. Open Creative → YouTube Experiments.
4. Create a test with at least two variants. Add video IDs to display current YouTube Analytics for each video. Add an HTTPS destination to enable tracked redirect links.
5. Start the experiment. Staff must manually implement the planned treatment in YouTube Studio and use the correct variant link in descriptions, pinned comments, campaigns or other placements.
6. Record only ERP transactions for which the team has evidence of a content response.

## Verification status
Migration committed but unapplied. No live click redirects, YouTube experiments, ERP attribution records, Prisma validation/generation, TypeScript checks, lint, build, automated tests, staging tests or production deployment have been run.
