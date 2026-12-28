# Phase 2W — AI Campaign Execution, WhatsApp/Email Delivery & ROI Tracking

## Implemented
- Adds a tenant-scoped campaign delivery ledger with one unique delivery record per frozen campaign recipient.
- Adds protected dispatch worker: `POST /api/customer-campaigns/execute`, authenticated by `CAMPAIGN_EXECUTION_CRON_SECRET`.
- Worker only considers APPROVED campaigns; rechecks the latest channel-specific MARKETING consent immediately before each send; suppresses withdrawn consent or missing destinations; rechecks that the campaign remains approved before each recipient.
- WhatsApp delivery uses the campaign's exact locally enabled, Meta-approved template and connected tenant phone-number ID. Provider message IDs are stored and delivery/read/failure receipts are reconciled through the existing signed Meta webhook at `/api/whatsapp/webhook`.
- Email delivery uses Resend HTTP API. Adds a per-recipient unsubscribe URL, RFC-style List-Unsubscribe headers and a one-click endpoint at `/api/customer-campaigns/unsubscribe`. The endpoint appends a WITHDRAWN EMAIL/MARKETING consent event; it does not delete consent history.
- Optional tracked email CTA destination is captured on the campaign. Clicks pass through `/api/customer-campaigns/click` and update the delivery ledger before redirecting.
- Adds signed Resend webhook endpoint at `/api/customer-campaigns/resend-webhook` for delivered/bounced/failed receipts.
- Campaign Intelligence now reports eligible audience, send count, delivered, read, email clicks, failures, manager-verified conversions and attributed value by currency.

## Required environment and operations
- Dispatch: `CAMPAIGN_EXECUTION_CRON_SECRET` and a scheduler that POSTs to `/api/customer-campaigns/execute` with `Authorization: Bearer <secret>`.
- WhatsApp: existing `WHATSAPP_ACCESS_TOKEN`, tenant `whatsappPhoneNumberId`, and exact enabled Meta-approved template.
- Email: `RESEND_API_KEY`, `CAMPAIGN_EMAIL_FROM`, `NEXT_PUBLIC_APP_URL`, and `RESEND_WEBHOOK_SECRET`; configure Resend webhook to POST to `/api/customer-campaigns/resend-webhook`.
- The campaign click destination is optional and applies to email CTA only. Meta template button URLs are not rewritten in this phase.

## Measurement and safety boundaries
- No message is sent when a campaign is merely created or approved. Dispatch is a separate protected worker action.
- The worker processes at most 10 approved campaigns and 100 eligible recipients per campaign per invocation. Schedule repeated invocations to drain larger audiences; review provider rate limits before choosing cadence.
- No automatic retry after an ambiguous/failed attempt. Unique recipient delivery rows prevent duplicate dispatch from subsequent worker runs; reconcile provider state before operationally retrying a failed delivery.
- WhatsApp read/delivered/failure metrics are provider receipts. Email delivered/bounced/failed metrics are Resend webhook events. Email clicks are tracked only when a destination URL is configured. Email opens are intentionally not tracked.
- WhatsApp CTA click attribution and automatic order/POS conversion attribution are not implemented. Phase 2V's manager-verified conversion attribution remains the source for attributed transaction value.
- Attributed revenue is not proof of cash collected, accounting-recognized revenue, gross margin, profit, or causal/incremental campaign lift. No marketing spend/cost model is present, so this phase does not calculate true financial ROI.
- Email unsubscribe records are append-only consent events. Existing customer consent/approval rules remain authoritative.

## Migration and verification
- Migration: `20261228250000_campaign_delivery_engagement`.
- Migration is committed but not applied.
- Prisma validation/generation, TypeScript, lint, production build, provider sandbox tests, webhook signature tests, RBAC, tenant-isolation, concurrency/idempotency and staging verification have not been run.
- No deployment, provider credential setup, scheduled worker activation, or live customer campaign send occurred.
