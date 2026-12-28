# Phase 3I — AI Autonomous Content Production Studio, Creative Generation & Brand-Safe Multichannel Adaptation

## Delivered
- Adds `ContentProductionJob` and migration `20261228370000_content_production_brand_safety`.
- Adds `/api/creative/content-production` and `/creative/content-production`.
- Links Production Studio from the Phase 3H Content Strategy workspace.
- Uses existing AI provider selection and `draftSocialCaption` helper (Anthropic preferred, Gemini fallback when configured).
- Produces three caption options and platform-specific hashtags/media briefs for selected supported platforms.
- Applies configured brand voice: tone, audience, guidelines, examples, lexicon and banned words.
- Requires explicit staff-supplied verified facts; prompts forbid invented product attributes, prices, materials, stock, offers, reviews, warranty and delivery claims.
- Can start from an approved Phase 3H content brief.
- Supports up to six platform variants per production request.
- Manager approval required; creator cannot self-approve.
- After approval, staff can convert an individual platform variant into a `SocialPost` in DRAFTING status, assigned to a tenant creative group.
- Records converted SocialPost IDs on the production job.

## Workflow
1. Select brand and optionally an approved strategy brief.
2. Enter objective, creative angle, audience, CTA and verified facts.
3. Select target platforms.
4. AI drafts platform-adapted caption options, hashtags and media briefs.
5. Different manager approves the production package.
6. Creative staff select a platform/variant and create a SocialPost draft.
7. Continue using existing asset upload, schedule and publish approval workflows.

## Safety and limitations
- Text generation only: no final image/video file rendering, image editing, video editing or automatic resize is performed in this phase. The studio creates media briefs for creative production.
- The generated caption options are model output and must be checked by staff against current product/catalogue, inventory, prices, promotions and legal/compliance requirements.
- Brand voice is applied when configured; blank settings use a neutral premium fallback.
- Approval applies to the production package; generated SocialPosts are DRAFTING and must pass the existing post-level approval before scheduling or publishing.
- No platform accounts are called and no external content is published.
- Supported platforms match current SocialPlatform enum; YouTube is not yet supported by this SocialPost workflow.
- No automatic product catalogue, inventory or pricing verification is integrated into this phase.

## Verification
- Confirmed schema model and Business/Brand/MarketingContentBrief relations by re-fetching files.
- Confirmed API and workspace files exist in GitHub.
- Prisma validation/generation, TypeScript, lint, build, tests, RBAC, tenant isolation and staging verification have not been run. Apply migration and regenerate Prisma Client before deployment.
