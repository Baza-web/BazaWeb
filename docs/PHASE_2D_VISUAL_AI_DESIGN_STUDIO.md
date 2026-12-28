# Phase 2D — Visual AI Design Studio

## What was added
- Creative Hub route: `/creative/visual-design`.
- Server route: `POST /api/creative/visual-design`.
- Uses the selected tenant-owned agent and exact immutable prompt version.
- Reads curated memory for the same agent and business.
- Generates one image using OpenAI Images API (`gpt-image-1`).
- Supported visual directions: white-background product, luxury editorial, technical concept sketch, and concept moodboard.
- Supported ratios: square, portrait 4:5, and landscape.
- Stores the generated PNG through the app's existing Vercel Blob / VPS upload storage policy.
- Persists image URL, brief, style, ratio, memory snapshot, provider/model and NEEDS_REVIEW status in AgentRun.
- Saved run appears in the Phase 2C Approval Centre; reviewer can approve, reject or request revision.

## Configuration
Add `OPENAI_API_KEY` to the server environment. Never expose it to the browser or commit a real key.
Image persistence requires the existing storage configuration:
- Vercel: `BLOB_READ_WRITE_TOKEN`.
- VPS: writable persistent `public/uploads` storage as configured by the deployment.

## Important limitations
- One generated image per request in this initial implementation.
- No reference-image upload, inpainting, image editing, background removal, automatic Shopify listing creation or publishing yet.
- Approval is a human review record only. It does not verify manufacturing feasibility, dimensions, stone specifications, pricing or stock.
- The image is an AI concept and must not be represented as an exact production-ready CAD/render.
- OpenAI image generation incurs provider usage charges.

## Verification required before production
- Add `OPENAI_API_KEY` to staging/production server secrets.
- Confirm image generation model access and provider billing/limits.
- Run Prisma validation/generation, TypeScript, Next.js build, Playwright and cross-tenant authorization tests.
- Verify generated image storage on both Vercel Blob and VPS deployment modes.
- Run the regression crawl: `cd /opt/node-tools && node test_regression.mjs`.
- Review the PR before merging and deploy to staging before production.
