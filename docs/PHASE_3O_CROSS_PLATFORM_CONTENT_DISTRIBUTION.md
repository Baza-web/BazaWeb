# Phase 3O — AI Autonomous Cross-Platform Content Distribution, Performance Learning & Revenue Optimisation

## Delivered
- Brand-scoped distribution plans that start from an existing SocialPost.
- AI platform adaptations using brand voice settings, source title/caption/notes/images and the campaign objective.
- Platform targets: Instagram, Facebook, Pinterest, Telegram, Bluesky, TikTok, WhatsApp Status, Google Business and YouTube.
- Platform-specific titles, captions, hashtags, calls to action and format notes.
- Conversion of a reviewed adaptation into a separate native SocialPost in DRAFTING state, linked to the distribution variant. This reuses the existing Creative approval and platform publishing workflow.
- New SocialPost records are created with `autoPublish=false`; they are not scheduled, approved or published automatically.
- Cross-platform performance snapshots using the existing `MarketingContentPerformanceSnapshot` model. Managers can record impressions, reach, engagements, clicks, conversions, attributed revenue, gross profit, currency and evidence.
- AI cross-platform recommendations grounded in available performance snapshots. Currency is kept on each observation; AI is instructed not to aggregate different currencies or claim causality.
- Manager approve/reject decisions for recommendations.
- Workspace at `/creative/content-distribution`, API at `/api/creative/content-distribution`, Creative Hub navigation.
- Migration `20261228430000_cross_platform_content_distribution`.

## Publishing and connector boundaries
This phase reuses the existing SocialPost workflow; it does not add new platform API credentials or platform publishing adapters. Existing approved scheduled publishing is available only for destinations whose current cron connectors are implemented and configured (Instagram, Facebook, Pinterest, Telegram and Bluesky). Other targets (TikTok, WhatsApp Status, Google Business and YouTube) are adaptation drafts only in this phase and need their respective publishing integrations/permissions before automated publishing can be offered.

A generated distribution plan is a set of editable drafts. Converting a variant creates a normal SocialPost with auto-publish disabled. Staff must review, schedule and obtain the required approval before any supported platform cron can publish it.

## Performance and revenue boundaries
- Phase 3O records performance snapshots manually; it does not yet pull analytics automatically from Meta, Pinterest, TikTok, Google Business, YouTube or Shopify.
- Metrics depend on the evidence entered by staff and may be incomplete or measured over different time windows.
- Attributed revenue and gross profit are descriptive reported values, not proof that a post caused a sale. No automated customer identity matching, cross-platform attribution, refund adjustment, cash reconciliation or currency conversion is added.
- Recommendations are AI decision support. Approval does not automatically change budgets, publish posts or alter platform campaigns.

## Activation
1. Apply migration `20261228430000_cross_platform_content_distribution` and regenerate Prisma Client.
2. Deploy the application with an AI provider configured.
3. Open Creative → Content Distribution, select a brand and an existing source post.
4. Generate platform adaptations, review the copy and create separate SocialPost drafts for chosen destinations.
5. Complete existing scheduling and approval steps for supported platform publishing.
6. Record performance evidence and manager-verified revenue observations before generating growth recommendations.

## Verification status
Migration committed but unapplied. No Prisma validation/generation, TypeScript checks, lint, build, automated tests, staging checks, live platform sync, AI adaptation run or social publishing was performed. No external platform credentials were changed.
