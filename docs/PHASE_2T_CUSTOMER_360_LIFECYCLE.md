# Phase 2T — Unified Customer 360, Omnichannel Identity & Consent-Governed Lifecycle

## Implemented
- Adds explicit tenant-scoped CustomerChannelIdentity links for POS, WhatsApp, email, Shopify, Sell Anything and other channel identifiers.
- Staff must select an existing Customer and explicitly link the external identity. The system never auto-merges customers by matching phone/email.
- Adds append-only CustomerConsentEvent history by channel and purpose (SERVICE or MARKETING), including GRANTED/WITHDRAWN, source, evidence reference, capture time and recording staff ID.
- Adds CustomerLifecycleTask for staff-managed customer follow-up with due date, channel, purpose and completion audit.
- Adds read-only Customer 360 API at GET /api/customers/360 with customer profile, linked identities, latest consent state, recent POS sales, orders and lifecycle tasks.
- Adds POST actions: link_identity, record_consent, create_task, complete_task.
- Tenant scoped by businessId. All customer and identity references are checked within the active business.
- Existing Sell Anything and Shopify databases remain isolated; their identifiers can be explicitly linked, but no cross-database access or automatic connector sync is created.
- No outbound messaging is triggered by this phase.

## Consent and lifecycle safeguards
- Consent history is append-only; withdrawal is recorded as a new event, not destructive overwrite.
- Latest event per channel and purpose is the effective state displayed in the profile.
- Consent capture requires source and evidence reference; an evidence reference is a pointer, not proof by itself. The business must retain the underlying consent artifact.
- Marketing and service permissions are separate. A service consent does not imply marketing consent.
- Lifecycle tasks are internal staff work only. No automatic WhatsApp/email/SMS send, scheduler, broadcast, audience export or AI-generated outreach.
- Existing WhatsApp conversation consent fields remain in place; this phase does not silently treat them as CustomerConsentEvent records. A future verified migration/bridge should reconcile them.

## Data limitations
- Identity links are manually curated and do not deduplicate customer records.
- A channel identity external ID is unique only within the tenant and channel. Phone/email may be shared by families; never merge on contact match alone.
- Sales and orders are shown as separate sources and are not summed together.
- POS Sale has no currency field in the current model; sales values are shown as stored amounts and should not be mixed across tenants.
- Recent activity is bounded (100 POS sales and 50 orders per customer; up to 200 customer profiles per request).

## Verification
- Migration committed but not applied.
- Prisma validation/generation, TypeScript, lint, production build, RBAC, tenant-isolation, duplicate-identity and staging tests have not been run.
- No deployment, data migration, customer merge, external sync or outbound customer contact has occurred.
