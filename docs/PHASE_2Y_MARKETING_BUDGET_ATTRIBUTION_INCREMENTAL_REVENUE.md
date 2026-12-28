# Phase 2Y — AI Marketing Budget Allocation, Multi-Channel Attribution & Incremental Revenue Intelligence

## Included
- Tenant-scoped marketing budget allocations by channel and optional campaign, with date window, currency and planning status.
- Append-only spend entries with channel, optional campaign, source, currency, date, evidence note and external reference.
- Verified marketing touchpoint register for customer/channel/campaign attribution evidence. Records are staff-entered; no external account data is fabricated or fetched.
- Management API at `/api/customer-campaigns/roi` for recording budgets, spend and touchpoints and reading period summaries.
- Dashboard at `/customer-campaigns/roi`, linked from Campaign Intelligence.
- Currency-separated spend, budget and manager-verified conversion values. No cross-currency aggregation.
- Channel/campaign performance includes recorded spend, attributed value, attributed conversion count and ROAS where spend exists in the same currency.
- Attribution views expose first-touch, last-touch and linear allocation over verified touchpoints as analytical views only. Revenue is allocated fractionally for comparison and is not a new accounting record.
- Experiment comparisons from Phase 2X can be reviewed alongside campaign metrics; this release does not claim causal incremental lift because existing A/B experiments do not include an unexposed randomized holdout.

## Controls and limitations
- Owner/Admin/Manager permission required for writes and management reporting.
- Spend and budget values are manually entered evidence, not live Meta/Google/Shopify/Resend costs.
- External platform connectors, automated spend ingestion, currency conversion, accounting journal posting and payment reconciliation are not included.
- ROAS is attributed transaction value divided by recorded spend; it is not gross-margin return, profit, cash collected or causal ROI.
- Touchpoint attribution is based only on recorded and verified touchpoints. Missing journeys can bias first/last/linear views.
- “Incremental revenue” is not asserted. A future controlled holdout design with power analysis and pre-registered measurement window is required before causal incrementality claims.
- No budget is automatically moved, campaign is auto-paused, or message dispatched by this module.
- Migration committed but unapplied. Prisma validation/generation, TypeScript, lint, build, RBAC, tenant-isolation, statistical and staging tests have not been run.
