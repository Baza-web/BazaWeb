# Phase 3J — AI Autonomous Visual Creative Generation, Product Image Intelligence & Video Production Engine

## Delivered
- Adds `ContentVisualAsset` and migration `20261228380000_visual_creative_assets`.
- Adds `/api/creative/visual-studio` and `/creative/visual-studio`, linked from Phase 3I Content Production Studio.
- Adds server-side Gemini image generation helper using `gemini-2.5-flash-image`; enabled only when `GOOGLE_AI_API_KEY` is configured.
- Generates platform-directed image creatives in 1:1, 4:5, 9:16, 16:9 and 3:4 aspect ratios.
- Accepts optional product reference image (PNG/JPEG/WebP, max 10 MB), validates actual image file signature, and sends it as a model reference.
- Uses verified facts and approved production package/brand context in the prompt; explicitly prohibits invented material, gemstone, price, offer, stock, certification, testimonial and warranty claims.
- Stores generated image files using existing Vercel Blob or VPS upload storage policy.
- Generates text-only video storyboards using the existing configured text AI provider.
- Requires approved production package before image/storyboard generation.
- Requires independent manager approval of generated visual assets.
- Approved images can be attached only to a same-tenant SocialPost in DRAFTING status and matching platform.
- Stores prompt, asset URL, type, ratio, status, creator and approver.

## Workflow
1. Approve a Phase 3I production package.
2. Open Visual Creative Studio.
3. Select platform and output ratio.
4. Optionally upload a product reference image for visual guidance.
5. Generate image or video storyboard.
6. Manager reviews/approves visual asset.
7. Attach approved image to a matching platform SocialPost draft.
8. Continue existing post-level review, scheduling and publishing workflows.

## Boundaries and safety
- Image generation requires `GOOGLE_AI_API_KEY`, Gemini image model availability and provider billing/access. Anthropic-only installations can still generate text storyboards but cannot generate images through this feature.
- Generated visuals may alter fine jewellery details, stones, metal, proportions or engravings. Human comparison against the real product is mandatory; generated images must not be represented as exact product photography without verification.
- Video production currently creates a storyboard only. It does not render video, audio, animation or edit footage.
- No automated crop/resize of an existing source image; aspect ratio is requested at generation time.
- No automatic SocialPost scheduling or external publishing.
- Product reference images are processed in memory for the generation request and are not stored as a separate reference asset by this route.
- This phase does not integrate inventory, catalogue price or live offer verification.

## Verification
- Re-fetched and checked schema relations, migration, API, workspace and AI helper files.
- Prisma validation/generation, TypeScript, lint, build, tests, RBAC, tenant isolation and staging verification have not been run. Apply migration and regenerate Prisma Client before deployment.
