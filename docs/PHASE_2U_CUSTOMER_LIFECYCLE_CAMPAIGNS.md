# Phase 2U — AI Customer Lifecycle Orchestration & Campaign Approval Centre

## Implemented
- Tenant-scoped campaign plan and recipient snapshot models.
- API: `/api/customer-campaigns`; dashboard: `/customer-campaigns`.
- Explainable segments: all consented, recent POS buyers, dormant 90+ days, birthdays this month and anniversaries this month.
- Eligibility requires latest explicit `MARKETING / GRANTED` event for the exact channel. Missing destination or consent is suppressed and recorded.
- Recipient snapshot is created with the plan; manager approval rechecks consent and suppresses withdrawals since preview.
- WhatsApp campaigns require a named, enabled, locally marked Meta-APPROVED template before manager approval.
- Staff submission and manager approval, pause and cancel controls.
- Approval never sends or schedules messages.

## AI and segmentation truthfulness
- Segments are deterministic rules based on stored POS recency and customer date fields, not trained propensity models.
- Copy is staff-authored. AI copy generation, personalized product recommendations, predicted purchase probability, CLV targeting and revenue attribution are not implemented in this phase.

## Compliance boundaries
- Service consent never qualifies a customer for marketing.
- Consent is channel-specific; email permission does not authorize WhatsApp.
- Template status is staff-maintained, not live Meta catalogue sync.
- No outbound WhatsApp/email, scheduler, audience export, delivery receipts or campaign revenue attribution.
- Future sending must add just-in-time consent and opt-out checks, template-variable validation, Meta policy-window enforcement, tenant-specific credentials, idempotency, rate limits, webhooks, delivery reconciliation and audit retention.
- Sell Anything and Shopify remain isolated; no cross-database access or sync.

## Verification
- Migration: `20261228230000_customer_campaign_approval`; committed but not applied.
- Prisma validation/generation, TypeScript, lint, build, RBAC, consent-revocation race, tenant isolation, audience correctness and staging tests have not been run.
- No deployment or customer contact occurred.
