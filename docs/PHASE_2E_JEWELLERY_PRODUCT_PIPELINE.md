# Phase 2E — Jewellery Design-to-Product Pipeline

## Workflow
1. Staff select a visual design that has already been approved in Phase 2C.
2. Staff enter confirmed product facts (material, weight, dimensions, colour, cut, clarity, treatment, origin, finish, gemstone and other specifications).
3. AI generates a Shopify listing draft: product title, HTML description, product type, tags, SEO title/description, image alt text, highlights and a missing-facts checklist.
4. The listing is saved as an AgentRun and enters the existing Approval Centre as NEEDS_REVIEW.
5. Owner/Admin approve the listing. The source visual must also remain APPROVED.
6. Owner/Admin explicitly choose Create unpublished Shopify draft. The app uploads the approved image through Shopify staged uploads and creates a Shopify product with status DRAFT.
7. Staff complete pricing, SKU, inventory, variants and any remaining specifications in Shopify Admin. Publishing is a separate manual action.

## Data model
- ProductDraft links the approved visual run to the product-listing AgentRun and records Shopify product GID/Admin URL.
- Migration: `20261228100000_jewellery_product_pipeline`.
- Business, brand and creator relations are persisted. Unique listingRunId prevents multiple product draft records for one listing.

## Routes
- `GET/POST /api/creative/product-pipeline` — list approved visuals and saved product drafts; generate a listing from an approved visual.
- `POST /api/creative/product-pipeline/shopify-draft` — Owner/Admin-only Shopify draft creation after both approvals.
- UI: `/creative/product-pipeline`.

## Shopify integration
- Uses the brand's existing encrypted Shopify Client ID/Secret connection in Creative Hub → Channels.
- Uses Shopify Admin GraphQL API version 2026-10 (latest stable as checked 28 Dec 2026).
- Requires the connected app to be installed with the `write_products` scope and permission to create products.
- Uses `stagedUploadsCreate` for image transfer; no public VPS image URL is required.
- Product is explicitly created with status DRAFT. This implementation does not publish to a sales channel.
- A creation lock is stored before the external create request to reduce duplicate products from double-clicks/concurrent requests. If the request times out ambiguously, check Shopify Admin before retrying; do not clear the lock without reconciling whether Shopify created the product.

## Accuracy and safeguards
- AI is instructed to use only the confirmed facts and list unknown details instead of guessing.
- The UI starts with no assumed material; staff must confirm it.
- AI-generated description HTML is sanitized to a small safe tag allowlist.
- No price, SKU, inventory, variant pricing, certificate, warranty, delivery estimate or production feasibility is invented.
- Product draft creation is gated on approval of both source visual and listing.
- Only Owner/Admin can create Shopify products. Credentials remain server-side and encrypted at rest.
- Shopify draft creation is a real external write, so the UI asks for explicit confirmation. No automatic publication.

## Setup and verification
- Ensure the brand's Shopify connection in Creative Hub → Channels has write_products scope.
- The Phase 2C and Phase 2E Prisma migrations must both be deployed before using this feature.
- Run `npx prisma validate`, `npx prisma generate`, `npx tsc --noEmit`, `npm run build`, Playwright authorization/tenant tests and the full regression crawl.
- Verify a draft product and staged image in a Shopify development store before enabling this in production.
