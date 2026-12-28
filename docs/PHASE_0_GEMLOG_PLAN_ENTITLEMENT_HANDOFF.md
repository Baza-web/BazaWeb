# Phase 0 — GemLog/Baza ERP plan entitlement verification

Repository: `Baza-web/BazaWeb`. The narrow candidate is based on main `40e40d0634562da59b70600f79a81a8ef7132ca7`, not the large Phase 2A–3W draft PR #37.

The prior plan feature/seat UI work is commit `d2d055cb752b364b279d0e1d95181213c05165db` and is already in that main history. This change keeps that tier matrix and the deliberately privileged `grantedFree` exception, and applies the *same* current-business tier check inside independently callable paid Server Actions and authenticated paid export/OAuth API routes.

## Verification

- Shared pure tier policy and regression for FREE / STARTER / BASIC / PRO and explicit comped access.
- Paid module action source coverage, including nested creative and order actions; mixed-module WhatsApp-specific actions are gated without blocking ordinary base plan sales/settings.
- Real Next server with synthetic PostgreSQL tenants, actual authenticated HTTP exports, role denial, immediate downgrade under the existing signed session, and one real native supplier-form mutation regression with an authorized positive control. CI requires the exact disposable test DB and loopback origin; no real Stripe/Meta payments or accounts.
- Exact CI results are required before release. Existing production server's currently deployed Git revision and real billing configuration have not been read or changed.

## Boundaries and next review

This is not a certified full subscription lifecycle/route audit. Cancellation handling remains the documented separate follow-up; no access lockout or real billing activation is introduced. Prior approved scheduled jobs, incoming provider webhooks, public catalog/QR/customer URLs, background queues, seat limit race conditions, and deeper page/data authorization require separate explicit product behavior and review. Draft PR #37 introduces many additional APIs and must incorporate this feature authorization pattern and its own test inventory before deployment; this main-targeted change does not certify those routes. No migration, subscription records, customer data, external service, main branch or deployment change is executed here.

## Backup read-only assessment

- `scripts/backup.sh` uses a full PostgreSQL dump plus a local uploads tar archive targeting the Docker Compose project resolved from the script/config. The database dump must be nonempty, but the script does not generate a deployment Git/image/schema fingerprint or a checksum manifest. Offsite copy commands are optional/commented. A current scheduled run and restore proof require the actual authorized VPS context; neither is inferred from this repository.
- `src/app/api/cron/drive-backup/route.ts` builds per-business spreadsheets from `src/lib/backupData.ts` (customers, sales, inventory, purchasing, ledger, staff), which are not a complete database backup. It deliberately omits shared local uploads where there is more than one business, to avoid cross-tenant disclosure. Do not interpret these exports as a full recoverable snapshot of the latest ERP.
- Before Claude deploys: verify the running server's Git revision/image and exact Compose project/database; record the backup archive timestamp, hashes, schema migration state, and an independently tested isolated restore. Do not run the in-place `scripts/restore.sh` against production to validate it. Keep current production untouched while the isolated test is completed.

No real deployment or data backup was run by this candidate.

Main's latest partial YouTube experiment page referenced a client/API that is not in main. This candidate replaces only that incomplete page with a truthful, plan-gated unavailable notice to avoid an unresolved import. No experiments are executed; the feature can be restored when the complete separate integration is verified.
