# Phase 2Q — AI Sales Automation Execution & WhatsApp Compliance Engine

## Implemented
- Extends follow-up lifecycle with SENDING, SENT and FAILED states.
- Adds business-scoped Meta template registry with language, category, exact approved components, Meta status and enable/disable control.
- Adds consent source, evidence reference and captured-at fields alongside the existing manager verifier.
- Adds outbound attempt log with provider message ID and delivery/read/failure receipt timestamps.
- Adds a protected execution endpoint that only claims manager-approved, due follow-ups and rechecks consent, customer-service window and approved template eligibility immediately before sending.
- Uses each tenant's configured WhatsApp phone-number ID; access token remains server-side.
- Text messages are sent only inside the rolling 24-hour customer service window. Outside it, only an enabled template whose stored Meta status is APPROVED is eligible.
- Uses bounded execution batches and one claim per follow-up; no customer broadcasts.
- Meta webhook status receipts update the matching delivery attempt.

## Required environment
- Existing `WHATSAPP_ACCESS_TOKEN`.
- `WHATSAPP_EXECUTION_CRON_SECRET` (long random secret) for the scheduler endpoint.
- Existing tenant `Business.whatsappPhoneNumberId` must be configured.
- The Meta webhook must subscribe to message status updates and use the existing `WHATSAPP_APP_SECRET`.

## Important controls and limitations
- Template registry entries are not automatically verified against Meta. An Owner must enter the exact approved template name, language and components and explicitly mark the record APPROVED only after confirming it in Meta Business Manager. Never mark a template approved merely because it exists locally.
- Stored template components must match the approved Meta template and include valid parameters; this implementation sends the stored approved component JSON without generating variable values.
- Consent source/evidence reference are recorded, but the business remains responsible for retaining the underlying opt-in evidence and ensuring it is valid for the message purpose and jurisdiction. Manager verification is not proof by itself.
- The 24-hour window is calculated from the latest inbound customer message timestamp.
- A provider API acceptance is recorded as SENT/accepted; delivery and read receipts are separate webhook states.
- No automatic retries are performed after a failed/ambiguous provider attempt. This avoids duplicate customer messages. A manager must review and explicitly re-queue a failed follow-up.
- No live sends were performed in implementation. The endpoint is inert until a scheduler calls it with the cron secret.
- No salesperson revenue attribution or commission calculation is inferred; that requires explicit quote/order owner capture in a separate attribution change.
- Migration, Prisma validation/generation, TypeScript, build, role tests, webhook tests and staging verification remain outstanding. No deployment or migration application has occurred.
