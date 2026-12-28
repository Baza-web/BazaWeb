# Phase 2C — Agent Memory, Version Control & Approval Centre

## Scope
Phase 2C adds a tenant-scoped foundation for reusable AI agents:
- Agent definitions can be business-wide or associated with a brand.
- Prompt versions are immutable snapshots. Editing/restoring creates a new version; prior versions are never overwritten.
- Agent runs persist the exact agent/version, input, output, creator and status.
- Human decisions are append-only review records with reviewer and timestamp.
- Curated memory entries are explicit, attributed business knowledge, separate from hidden model memory.
- Silver Boutique's jewellery design agent automatically persists each generated result as a run requiring review.

## Access rules
- Creative Hub access is required to view agents and run/retrieve outputs.
- Owner/Admin only can create agent definitions, create prompt versions, add curated memory, and approve/reject/request revisions.
- Every record stores businessId and all API queries explicitly scope by the authenticated session's businessId. Brand references are checked against the same business.
- Approval does not publish products, create orders, or authorize manufacturing.

## Routes
- `/creative/agent-control` — registry, version history, curated memory and approval centre.
- `GET/POST /api/creative/agent-control` — list/create agent definitions and initial version.
- `GET/POST /api/creative/agent-control/[agentId]` — read history; create immutable versions or memory entries.
- `POST /api/creative/agent-control/runs` — persist a run against an existing version.
- `POST /api/creative/agent-control/runs/[runId]/review` — record an Owner/Admin review decision.
- Existing jewellery design endpoint now creates/uses its canonical agent/version and persists each output as NEEDS_REVIEW.

## Database
Migration: `20261228090000_agent_memory_versioning_approval`.
Models: AgentDefinition, AgentVersion, AgentRun, AgentReview, AgentMemory.
The migration is committed but has NOT been applied to a live database in this development session. Run `npx prisma migrate deploy` in the deployment environment after review, then regenerate Prisma Client and deploy the application.

## Verification still required
- `npx prisma validate`
- `npx prisma generate`
- `npx tsc --noEmit`
- Playwright UI and API authorization tests, including cross-tenant isolation and simultaneous review attempts.
- Full regression crawl: `cd /opt/node-tools && node test_regression.mjs`.
- Secret scan and production deployment smoke test.

Do not treat this phase as production-ready until the migration is applied and all checks pass.
