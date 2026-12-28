# Phase 3D — AI Autonomous Growth Decision Engine & Marketing Budget Optimisation

## Included
- Adds manager-only decision API: `/api/customer-campaigns/decision-engine`.
- Adds decision workspace: `/customer-campaigns/decision-engine`, linked from Growth Command Centre.
- Adds `MarketingBudgetDecision` and migration `20261228320000_marketing_growth_budget_decisions`.
- Analyses Meta Ads and Google Ads spend in one currency and selected 14–90 day period.
- Uses manager-confirmed Shopify-to-ERP revenue reconciliations and campaign attribution credits to estimate channel-attributed revenue and gross profit. Sale gross profit is allocated to campaigns in proportion to verified credited revenue share.
- Calculates channel gross-profit return on spend, attributed ROAS and platform conversion CAC as a secondary metric.
- Requires positive spend, attributed revenue and estimated gross profit in both channels before proposing a reallocation.
- Manager supplies current Meta and Google budgets. Proposal preserves total budget and caps movement at a manager-selected maximum of 10%.
- Every decision is persisted with evidence JSON and confidence label. A different manager must approve or reject.
- Existing incrementality tests are surfaced as context; they are not used to claim Meta-vs-Google causal superiority because current tests are campaign-level and not ad-channel randomized.

## Safeguards and limitations
- This is a deterministic decision engine, not a trained AI model. The UI name "AI" describes the intended product capability; recommendations are computed from explicit rules and evidence.
- Gross-profit attribution is an estimate. It allocates ERP sale gross profit by campaign revenue credit share and inherits incomplete touchpoint capture, cost coverage and currency-verification limitations.
- Platform conversion counts are secondary; they are not equivalent to verified ERP customers or transactions.
- The current budget values are manually supplied; no provider budget endpoint is called and no advertising account is changed.
- Approval records governance only. It does not execute the proposed budget movement.
- No automatic campaign pause, ad creation, bid adjustment, daily pacing or rollback operation.
- The current experiment sample does not support channel-level causal lift claims.
- Migration committed but unapplied. Prisma validation/generation, TypeScript, lint, build, integration tests, RBAC and staging verification remain outstanding.
