# Phase 3E — AI Autonomous Advertising Execution, Campaign Control & Continuous Optimisation

## Implemented
- Adds tenant execution policy with disabled-by-default state, emergency stop ON by default, allowed providers, maximum percentage movement and maximum daily budget.
- Adds immutable execution audit events and idempotency key.
- Adds manager execution workspace `/customer-campaigns/execution`, linked from Growth Command Centre and Phase 3D decision engine.
- Adds API `/api/customer-campaigns/execution`.
- Supports owner-only policy configuration, manager request, independent approval and third-person execution.
- Meta execution updates a specified ad set daily budget through Graph API.
- Google execution updates a specified campaign budget resource through Google Ads mutate API.
- Execution requires an approved Phase 3D decision, active connection, allowed provider, enabled policy, emergency stop OFF, policy budget cap and maximum percentage movement.
- Separate resource-level approval is required. Requester cannot approve; requester and approver cannot execute.
- Execution events store provider, resource ID, current/requested daily budget, currency, actor, approval actor, status and provider response reference/error.
- Execution key prevents the same request key being submitted twice.
- Policy is rechecked at execution time, so emergency stop and updated limits block pending execution.

## Migrations
- `20261228330000_marketing_autonomous_execution_controls`
- `20261228330100_marketing_execution_idempotency`
- `20261228330200_marketing_execution_change_approval`

## Provider requirements
- Meta connection requires an access token with the necessary ad-set management permission; resource ID must be the intended ad set ID.
- Google connection requires OAuth refresh token, developer token, and the required campaign budget mutate permission; resource ID must identify the intended campaign budget.
- Meta daily budget uses currency minor-unit conversion; Google uses micros. Verify account currency and provider resource mapping before enabling.
- Current approved Phase 3D decision provides a channel-level ceiling; the operator must still choose a specific provider resource and daily amount. The separate request approval reviews that exact resource-level change.

## Deliberate safety boundaries
- No unattended execution, scheduler, autonomous campaign pause/resume, bid changes, creative edits or automatic rollback.
- The system does not infer campaign/adset-to-budget resource mappings; the manager supplies the exact resource ID.
- A provider success response means accepted by provider API, not independently verified final effective spend. Check Ads Manager/Google Ads after execution.
- Emergency stop prevents new execution and blocks pending execution at execution time. It cannot reverse a provider action already accepted.
- A successful API call does not guarantee that campaign delivery or pacing will immediately reflect the new budget.

## Deployment and verification
- Migration must be applied and Prisma Client regenerated.
- Verify OAuth scopes, Meta ad account permissions, Google Ads developer token/API access and account currency.
- Prisma validation/generation, TypeScript, lint, build, provider sandbox, RBAC, idempotency, concurrency, kill-switch and staging tests have not been run. No real provider budget was changed during implementation.
