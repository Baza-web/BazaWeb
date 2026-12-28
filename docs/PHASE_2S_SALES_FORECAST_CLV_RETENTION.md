# Phase 2S — AI Sales Forecasting, Customer Lifetime Value & Retention Intelligence

## Added
- Read-only, tenant-scoped endpoint: `GET /api/whatsapp-sales/forecast`.
- Dashboard: `/whatsapp-sales/forecast`.
- Three completed calendar months of POS sales history and current-month pace.
- Transparent blended month-end forecast: 50% current-month daily run-rate projection + 50% trailing-three-completed-month average.
- Repeat-customer rate, recorded customer sales value, average recorded value, and customer-level purchase recency.
- Staff retention queue: customers with a recorded POS sale at least 60 days ago; 60–119 days = re-engage, 120+ days = win-back.
- Tenant-scoped brand order summary based on existing Order records.

## Data definitions and boundaries
- Forecast uses POS `Sale.total` records only. It is a deterministic operational estimate, not a trained AI model, probability, or guarantee.
- POS Sale has no currency field in this schema. The dashboard formats amounts as LKR for the current Sri Lanka store context; verify each tenant's currency configuration before using it for finance decisions.
- Customer value is limited to Sale records in the six-month query window and only sales linked to a Customer. It is not true all-time CLV, profit, margin, or cash collected.
- Repeat means more than one linked POS Sale in the six-month window.
- Sales without a customer link are excluded from customer metrics.
- The retention queue is a human worklist, not automated outreach. Staff must confirm valid WhatsApp consent and Meta messaging-window/template compliance before contact.
- No identity stitching across changed phone numbers, no predictive churn score, no automated campaigns, no customer-level opt-in inference, no writes, and no schema migration.
- Existing Orders and POS Sales are distinct sources; this phase does not add them together to avoid double counting.

## Verification
- No database migration is required.
- Prisma validation/generation, TypeScript, lint, production build, RBAC tests, and staging verification have not been run.
- No deployment or customer outreach has been performed.
