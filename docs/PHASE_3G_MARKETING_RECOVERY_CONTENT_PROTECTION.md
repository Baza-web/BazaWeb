# Phase 3G — AI Autonomous Marketing Recovery, Campaign Health & Profitability Protection

## Delivered
- Adds `MarketingRecoveryAction` with tenant-scoped incident relation, documented checklist, content scope, requester, independent approver and completion attestation.
- Adds `/api/customer-campaigns/recovery` and `/customer-campaigns/recovery`.
- Recovery plans support spend verification, connector restoration, revenue verification, campaign profitability protection, content queue protection, corrective content briefs and provider-budget verification.
- Plans require independent manager approval; requester cannot approve. Completion is recorded separately and remains a staff attestation.
- Adds a gross-profit-to-spend protection threshold to `MarketingMonitoringPolicy` (default 0.8x, owner configurable). Monitoring creates a HIGH/CRITICAL incident when estimated attributed gross profit divided by imported spend falls below threshold.
- Adds migration `20261228350100_marketing_profitability_protection` in addition to `20261228350000_marketing_recovery_content_protection`.

## Content Engine integration
- Adds `ContentMarketingProtection` panel to the Creative Hub at `/creative`.
- Adds read-only `/api/creative/marketing-protection` for Creative Hub users.
- Exposes open spend, revenue, connector, execution and profitability incidents with guidance to verify product stock, prices, promotion dates, landing pages and campaign claims before content is scheduled or published.
- Exposes count of content-linked recovery plans and link to recovery workspace.
- Content protection recovery plans can specify affected brands/platforms and create corrective content briefs as checklists.
- Does not silently edit or delete SocialPost records, pause schedules, revoke auto-publish approvals or publish content. Existing SocialPost approval workflow remains authoritative.

## Safeguards / limitations
- Recovery plans are approval-governed checklists, not autonomous provider operations. No automatic campaign pause/resume, bid changes, budget rollback or publishing action is executed in this phase.
- Profitability guard uses estimated campaign-attributed gross profit allocated from confirmed ERP reconciliations in proportion to attributed revenue. It excludes incomplete cost categories and is sensitive to attribution coverage; it is a guardrail signal, not accounting profit.
- Staff must verify provider budget and campaign state before using Phase 3E execution controls. Phase 3E still requires separate approval and third-person execution.
- Content alerts are read-only and advisory. Existing scheduled posts and auto-publishing are not automatically paused.
- No email, WhatsApp or push notification delivery is added.

## Migrations
- `20261228350000_marketing_recovery_content_protection`
- `20261228350100_marketing_profitability_protection`

## Verification
- Apply migrations and regenerate Prisma Client before deployment.
- Prisma validation/generation, TypeScript, lint, build, tests, RBAC, multi-tenant isolation and staging verification have not been run. No provider budget, campaign status or social content was changed by this build.
