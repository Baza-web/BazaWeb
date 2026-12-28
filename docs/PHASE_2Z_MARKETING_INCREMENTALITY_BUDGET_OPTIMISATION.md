# Phase 2Z — Marketing Incrementality & Controlled Budget Optimisation

## Included
- Randomized 80/20-by-default treatment/holdout assignment from a frozen, eligible campaign recipient snapshot. The holdout is not sent the tested campaign by this module; dispatch suppression must be enforced by the sender before any test can run.
- Test declaration includes currency, outcome window and minimum sample per arm. Manager approval is separate from test creation.
- One staff-verified transaction outcome per assigned customer with recorded revenue and gross profit in the declared currency.
- Incrementality report calculates treatment/control conversion rate, revenue per assigned customer, gross profit per assigned customer, relative lift and an approximate two-sided two-proportion z-test.
- Sample size floor and significance gate prevent recommendations when evidence is weak. Results remain observational if exposure leakage, missing outcomes or non-random selection occurs.
- Budget proposals compare channel performance from Phase 2Y and create manager-approved proposed reallocations; no platform budget API or automatic money movement is called.

## Critical launch requirement
- The Phase 2W campaign dispatcher must be modified to suppress HOLDOUT assignments for the relevant campaign/test. Until that suppression is implemented and verified in the sender, do not approve or run a test; otherwise the holdout may receive campaign messages and the experiment is invalid.
- This release stores test assignment and reporting controls but does not activate dispatch or create an actual exposure event. Staff must reconcile outcomes and evidence.
- Budget proposals are recommendations only. Approval records governance; actual Meta/Google budget changes require a separately authorized connector integration and should remain separately confirmed.

## Statistical / financial boundaries
- Two-proportion z-test is approximate and unadjusted; no sequential testing, multiple-comparison correction, cluster randomization, stratification or power calculation is included.
- Gross profit is manually entered and evidence-backed; no automatic cost-of-goods or finance ledger calculation.
- Currency must match the test's declared currency; no FX conversion.
- Revenue/profit per assigned customer are descriptive unless exposure delivery and outcome capture are complete. No guaranteed causal claim.
- No AI budget movement or campaign dispatch. No external ad-platform data ingestion.
- Migration committed but unapplied. Prisma validation/generation, TypeScript, lint, build, RBAC, statistical tests, holdout leakage tests and staging verification remain outstanding.
