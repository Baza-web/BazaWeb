# Phase 3H — AI Autonomous Content Strategy, Campaign-to-Content Intelligence & Omnichannel Publishing Optimisation

## Delivered
- Adds tenant-scoped post performance snapshots, content recommendations and content briefs.
- Adds migration `20261228360000_marketing_content_strategy_intelligence`.
- Adds `/api/creative/content-strategy` and Creative Hub workspace `/creative/content-strategy`.
- Links the workspace from the Creative Hub's Marketing Protection panel.
- Reads tenant Social Posts and brands, captures post/platform performance snapshots (reach, impressions, engagements, clicks, conversions, attributed revenue, optional gross profit and currency).
- Creates directional, explainable platform recommendations from the last 90 days of manually recorded performance:
  - Higher-engagement platform/content scaling tests.
  - Click-to-conversion path improvements.
  - Gross-profit mix review where data exists.
  - Publishing time-window test from post publication timestamps (UTC).
- Requires at least three snapshots to generate insights; schedule windows require at least two posts and 100 aggregate reach.
- Supports manager accept/dismiss decisions for recommendations.
- Creates brand/platform-specific content briefs with objective, audience, creative angle and CTA; manager review is recorded separately.
- Supports all current SocialPlatform enum values.

## Content Engine workflow
1. Creative staff select a published Social Post and record its platform performance evidence.
2. Managers generate explainable content strategy recommendations.
3. Team accepts or dismisses recommendations.
4. Team creates platform-specific briefs for the selected brand.
5. Managers review briefs.
6. Creative staff still create or update actual Social Posts using the existing calendar and approval process.

## Boundaries
- Metrics are manually captured in this phase; automated Meta/Google/Pinterest/TikTok/YouTube organic post-insights ingestion is not added.
- Recommendations are deterministic, evidence-based heuristics, not a trained predictive AI model or causal attribution.
- Publishing-window signal is based on historical post timestamps in UTC; it must be converted to local time and tested before changing schedules.
- Brief approval does not automatically create, clone, schedule, or publish a SocialPost. Existing publishing approvals and platform integrations remain authoritative.
- No external social account is changed by this feature.
- Revenue/gross-profit insights depend on manual snapshot quality and ERP attribution coverage.
- Platform summary combines snapshot records; repeated snapshots can count the same post more than once, so treat totals as observation totals rather than unique post totals.

## Verification
- Apply migration and regenerate Prisma Client.
- Prisma validation/generation, TypeScript, lint, build, tests, role checks, tenant isolation and staging verification have not been run.
