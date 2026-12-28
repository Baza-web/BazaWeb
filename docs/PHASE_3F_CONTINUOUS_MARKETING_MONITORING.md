# Phase 3F — AI Continuous Marketing Performance Monitoring, Anomaly Detection & Automatic Recovery Centre

## Delivered
- Adds tenant-scoped monitoring policy, incident and scan-run audit models.
- Adds manager workspace `/customer-campaigns/monitoring`, linked from Growth Command Centre and execution centre.
- Adds manager API `/api/customer-campaigns/monitoring`.
- Detects:
  - Campaign daily spend spikes against up to seven preceding completed daily observations.
  - Declines in daily verified campaign-attributed revenue against preceding completed observations.
  - Stale or error-state Meta/Google/Shopify connections.
  - Failed platform sync runs.
  - Failed Phase 3E budget execution attempts.
- Excludes incomplete current UTC day from spend and revenue comparisons to reduce partial-day false positives.
- Thresholds configurable by Owner: spend spike percentage, verified revenue drop percentage and stale-sync hours.
- Incidents are deduplicated by tenant and signal key, severity-labelled, stored with evidence and recommended recovery action.
- Managers can acknowledge and resolve incidents. Scan runs are audited with records and incident counts.
- Manual scans available from workspace; bearer-secret endpoint supports scheduled scans for enabled tenant policies.

## Scheduled monitoring
- Configure `MARKETING_MONITOR_CRON_SECRET`.
- Configure deployment cron to POST `/api/customer-campaigns/monitoring` with `Authorization: Bearer <MARKETING_MONITOR_CRON_SECRET>` and JSON body `{}`.
- The worker scans up to 100 enabled tenant policies. Optional body `{"businessId":"<tenant-id>"}` restricts to one tenant.
- No hosting scheduler has been installed or activated. Enable monitoring in each tenant and configure a deployment scheduler.

## Detection boundaries
- Spend anomaly uses imported daily campaign spend and the previous available completed days. It is a threshold detector, not ML forecasting; sparse baselines are skipped.
- Revenue-drop detection uses verified MarketingAttributionCredit records linked to confirmed ERP reconciliations. Missing touchpoints or incomplete attribution can create false declines.
- Connector staleness depends on last successful sync metadata. Provider account health may change between syncs.
- Incident recommendations are advisory. They do not automatically pause/resume campaigns or change budgets.
- Recovery uses the separately approved Phase 3E execution workflow and existing emergency stop. No automatic rollback or unattended recovery is active.
- Notifications are in-app only; email, WhatsApp and push delivery are not configured.
- Monitoring does not yet measure account-level spend pacing vs planned budget, campaign ROAS decay, inventory stock-outs or website conversion telemetry.

## Migration and verification
- Migration: `20261228340000_marketing_continuous_monitoring`.
- Apply migration and regenerate Prisma Client before deployment.
- Prisma validation/generation, TypeScript, lint, build, unit/integration tests, scheduler, multi-tenant isolation and staging verification have not been run. No provider actions were executed by this monitoring build.
