# Phase 2X — AI Campaign Optimisation, A/B Testing & Predictive Customer Conversion Engine

## Implemented
- Adds manager-only Campaign Optimisation workspace at `/customer-campaigns/optimisation`, linked from Campaign Intelligence.
- Adds one experiment per campaign with 2–4 message variants, weighted deterministic assignment and a frozen recipient-to-variant record.
- Experiment setup is limited to campaigns still in DRAFT or READY_FOR_APPROVAL. Existing campaign submission, independent manager approval, consent checks and protected dispatch remain mandatory.
- Dispatch worker reads each recipient's persisted assignment and sends the corresponding variant. Email variants support different subjects and message bodies. WhatsApp variants must reference a locally enabled Meta-approved template for the same tenant; every selected variant template is validated before experiment creation.
- Results compare assigned, sent, delivered, clicked and manager-verified conversion counts/rates by variant, plus attributed transaction value.
- A simple two-proportion z statistic reports a candidate only after the minimum sample threshold is reached for the top two variants and the absolute z score reaches 1.96. Otherwise the result is explicitly marked insufficient evidence.
- Adds an explainable audience-scoring preview for currently marketing-consented customers in a selected segment/channel. Score is a heuristic from 0–80: purchase recency (0–40), recorded purchase frequency in the last 180 days (0–20), and manager-verified campaign conversions in the last 180 days (0–20).
- Scores are not persisted, do not use sensitive attributes, do not change consent, and do not trigger automatic targeting or sending.
- API: `/api/customer-campaigns/optimisation`.
- Migration: `20261228260000_campaign_experiments_optimisation`.

## Experiment methodology and limitations
- Variant allocation is deterministic hash-based weighted assignment, persisted once per eligible campaign recipient; it is not re-randomized on worker retries.
- Assignment occurs against the frozen eligible audience snapshot. Current marketing consent is still rechecked immediately before dispatch by the Phase 2W worker.
- A/B outcomes use manager-verified Phase 2V conversions. Attribution is not automatic and may be incomplete or biased by staff recording.
- The z-score comparison is a simple unadjusted two-proportion test, not a full sequential-testing framework. It does not correct for multiple comparisons, repeated peeking, channel/segment confounding or low-volume selection bias. Treat results as directional, not proof of causality.
- The current minimum sample default is 30 assignments per variant. It does not guarantee statistical power; use a larger sample for low conversion rates.
- The heuristic propensity score is not a calibrated probability, trained model, churn prediction or guarantee of conversion. It is based on recorded POS purchases and manual campaign attribution only; incomplete data can distort the ranking.
- Scoring is a preview of consented customers in the selected segment. It does not mutate campaign membership or automatically promote high-scoring customers into an audience.
- No automatic winner promotion, campaign copy mutation, offer/discount recommendation, AI budget allocation, send-time optimisation, holdout group, causal lift model or campaign spend/profit ROI is included.
- No campaign variant changes can be made after delivery assignment; create a new campaign/experiment for a new test.

## Verification and deployment
- Migration committed but unapplied.
- Prisma validation/generation, TypeScript, lint, production build, unit/statistical tests, RBAC, tenant isolation, provider sandbox, dispatch and staging tests have not been run.
- No campaign was dispatched and no deployment occurred.
