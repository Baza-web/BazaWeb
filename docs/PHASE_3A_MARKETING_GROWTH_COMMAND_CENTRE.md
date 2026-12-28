# Phase 3A — AI Marketing Intelligence & Growth Command Centre

## Included
- Adds normalized, idempotent marketing metric import records for META_ADS, GOOGLE_ADS and SHOPIFY sources.
- Protected ingestion endpoint: POST /api/customer-campaigns/growth. Bearer secret: MARKETING_INGESTION_SECRET. Import is capped at 1,000 records per request; unique provider references prevent duplicate metric rows.
- Import metrics: SPEND, IMPRESSIONS, CLICKS, CONVERSIONS, REVENUE, GROSS_PROFIT. Currency and metric date are explicit.
- Manager-only dashboard/API: /customer-campaigns/growth and GET /api/customer-campaigns/growth. Shows 30-day source performance, ROAS, CAC and gross-profit return per spend by currency.
- Recommendation engine compares Meta and Google imported gross-profit return per spend in a selected period, creates a directional budget proposal and requires independent manager approval.
- Recommendation evidence is persisted; approval is a governance record and does not call advertising APIs or move funds.

## Ingestion contract
- Configure MARKETING_INGESTION_SECRET on the server.
- Send POST /api/customer-campaigns/growth with Authorization: Bearer <secret>.
- Body contains businessId, source and records. Every record's channel must match its source. See API Zod schema for exact field constraints.
- An upstream scheduled connector/export process must fetch platform data and map provider records to stable externalReference values. This release does not perform OAuth, call Meta/Google/Shopify APIs, or schedule imports.

## Metric and financial boundaries
- ROAS = imported revenue / imported spend. CAC = imported spend / imported conversions. Gross-profit return = imported gross profit / imported spend.
- Values are source-reported and not automatically reconciled to ERP cash collection, POS, accounting ledger, refunds or COGS. Do not add Shopify sales and POS sales unless order identity/deduplication is implemented.
- The current recommendation compares aggregate channel efficiency and is directional, not causal. A valid holdout test remains required for incrementality claims.
- No autonomous platform budget changes, campaign pausing, ad creation, or payment action.
- The recommendation logic is deterministic rules, not a trained AI model. No AI-generated strategic recommendation is currently invoked.
- Migration committed but unapplied. Prisma validation/generation, TypeScript, lint, build, integration contract tests, tenant isolation, RBAC and staging verification remain outstanding.
