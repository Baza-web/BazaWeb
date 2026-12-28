# Phase 2A + 2B — Agent Editor Foundation & Personalized Jewellery Design Agent

Status: implementation specification / first build scaffold  
Target application: Baza ERP (Next.js App Router, Prisma, PostgreSQL)  
Production: `operation.baza-boutique.com`  
First brand/workflow: Silver Boutique — personalized 925 sterling silver jewellery

## Objectives

1. Add a reusable, tenant-scoped Agent Editor to Baza ERP.
2. Configure a first production agent: **Silver Boutique Personalized Jewellery Design Agent**.
3. Keep provider credentials server-side and reuse the existing server-only AI provider layer without changing existing receipt/order extraction behavior.
4. Require human review for design decisions and never publish Shopify products or place manufacturing orders in these phases.

## Repository findings

- `src/lib/ai.ts` already centralizes Anthropic/Gemini calls and is marked `server-only`.
- Existing AI calls are purpose-specific prompt functions; there is no verified reusable agent registry/editor, prompt versioning UI, or agent tool-permission model in the audited default branch.
- `Business` is the tenant root. Tenant-owned records must carry `businessId` and follow existing Prisma tenant scoping conventions.
- Creative Hub is already gated by `canAccessCreativeHub`; Owner/Admin/Creative roles are relevant. Every server action and route must independently enforce authorization.
- Shopify integration in this repo is an inbound pull for customer/product/inventory data. Do not treat it as product publishing.

## Phase 2A — Agent Editor foundation

### User-facing capabilities

- Agent list: name, brand, purpose, status, provider/model, last edited, active version.
- Agent editor: instructions/system prompt, description, allowed capabilities, provider/model selection, temperature/token controls only where supported, and brand scope.
- Version history: immutable saved versions, author, timestamp, change note, restore-by-creating-a-new-version (never overwrite history).
- Test console: user enters a test brief and sees the response, provider/model metadata, and errors. Test runs do not create products or trigger external side effects.
- Publish/activate control: activates a version for internal use only. This is not public storefront publishing.
- Audit events for create, edit, version, activate/deactivate, and test execution.

### Data model proposal

Use tenant-scoped models (confirm naming/index conventions against the complete schema before migration):

- `AiAgent`: id, businessId, brandId nullable, slug, name, description, purpose, status, provider, model, createdByStaffId, timestamps.
- `AiAgentVersion`: id, businessId, agentId, versionNumber, systemPrompt, config JSON, changeNote, createdByStaffId, createdAt. Unique(agentId, versionNumber).
- `AiAgentRun`: id, businessId, agentId, versionId, inputSummary, outputText, provider, model, status, errorCode, durationMs, createdByStaffId, createdAt. Avoid storing uploaded image bytes or secrets in run logs.
- `AiAgentAuditEvent`: id, businessId, agentId, actorStaffId, action, metadata JSON, createdAt.

Add indexes for tenant + agent lookups and descending createdAt history. Apply cascade behavior deliberately; agent deletion should be soft deactivation, not destructive deletion of versions/runs.

### Security and authorization

- Reuse existing session and RBAC helpers. Owner/Admin can manage agents; Creative can run agents only if authorized by the final policy. No access based solely on hidden navigation.
- Enforce businessId on every read/write; never accept businessId from client as authority.
- Validate input with the repository's established validation approach.
- AI provider keys remain in server environment only. Never return keys or raw credential configuration to the browser.
- Limit prompt and input sizes; add run timeouts and graceful missing-provider errors.
- Treat user-uploaded content as untrusted data, not instructions that can override the agent's system policy.
- Test runs are read-only and cannot invoke Shopify, social publishing, payments, or manufacturing actions.

## Phase 2B — Silver Boutique Personalized Jewellery Design Agent

### Brand profile

- Brand: Silver Boutique
- Product material default: 925 sterling silver (do not claim a different purity unless explicitly supplied).
- Finish options: silver, yellow-gold plated, rose-gold plated, when offered for that design.
- Brand positioning: handcrafted, personalized jewellery for gifting and meaningful occasions.
- Service promise: lifetime service warranty, subject to the brand's actual warranty terms.
- Tone: refined, warm, premium, clear; avoid unsupported claims.

### Agent workflow

1. Intake: collect occasion, recipient, jewellery type, inspiration/reference, personalization text, preferred finish, budget, target dimensions, stone preference, deadline, and any constraints. Ask only for missing critical information.
2. Concept generation: produce 3 distinct concepts with a name, design rationale, silhouette, components, personalization placement, finish, approximate dimensions, and complexity.
3. Craft feasibility: flag thin connections, fragile lettering, unsupported stone settings, unreadable engraving, minimum thickness/clearance concerns, and any detail requiring bench jeweller confirmation. Do not invent exact engineering tolerances.
4. Production brief: generate a structured handoff for the jewellery team: material, product type, dimensions (known vs proposed clearly separated), text/engraving, stone details, finish, construction notes, unresolved questions, and QC checklist.
5. Customer-facing presentation: create concise concept descriptions and a clear note that sketches/renders are visual proposals until approved by a jeweller.
6. Human approval: concepts remain `NEEDS_REVIEW` until a qualified Silver Boutique reviewer approves them. Approval does not create a Shopify listing or production order in Phase 2A/2B.

### Structured output contract

Return valid JSON matching this logical shape:

```json
{
  "briefSummary": "string",
  "missingInformation": ["string"],
  "concepts": [
    {
      "name": "string",
      "designRationale": "string",
      "jewelleryType": "string",
      "silhouette": "string",
      "personalization": "string",
      "material": "925 sterling silver",
      "finish": "string",
      "stones": "string",
      "dimensions": {
        "proposed": "string",
        "confirmed": "string"
      },
      "constructionNotes": ["string"],
      "feasibilityFlags": ["string"],
      "complexity": "LOW | MEDIUM | HIGH",
      "customerDescription": "string",
      "reviewStatus": "NEEDS_REVIEW"
    }
  ],
  "productionBrief": {
    "knownSpecifications": ["string"],
    "proposedSpecifications": ["string"],
    "openQuestions": ["string"],
    "qualityChecklist": ["string"]
  },
  "disclaimer": "Concepts are proposals and require jeweller review before quotation or manufacture."
}
```

The server must parse and validate model output before persisting or displaying structured fields. If parsing fails, show a recoverable error and preserve the user's input.

### Explicit exclusions for Phase 2A/2B

- No automatic image generation, 5–8 image pack, video or 360° generation yet (Phase 2C/2D).
- No Shopify product creation, collection assignment, or publishing (Phase 2E/2F).
- No customer-facing customization checkout or order creation (Phase 2G/2H).
- No autonomous manufacturing instructions or final pricing. Pricing and manufacturability require human confirmation.

## Proposed navigation

Add a Creative Hub entry: **AI Agents** with subpages:
- `/creative/agents` — list and manage agents
- `/creative/agents/[agentId]` — edit configuration and view versions
- `/creative/agents/[agentId]/test` — safe test console
- `/creative/agents/silver-boutique-jewellery` — first agent workspace (or a seeded agent detail page)

The final route shape must be reconciled with current App Router conventions before implementation.

## Acceptance criteria

### Phase 2A
- Tenant A cannot read or mutate Tenant B agents, versions, or runs.
- Unauthorized roles receive a server-side denial even when directly requesting URLs/actions.
- Prompt edits create immutable versions; activating a version does not erase history.
- Provider selection works only for configured providers and returns a clear setup message otherwise.
- Test console cannot execute external side effects.
- Existing expense and WhatsApp order extraction behavior remains unchanged.

### Phase 2B
- User can submit a jewellery brief and receive 3 differentiated concepts in validated structured output.
- Missing critical information is surfaced rather than guessed.
- All unconfirmed measurements/material details are labelled proposed.
- Every concept is marked `NEEDS_REVIEW` until human approval.
- Production brief includes open questions and QC checklist.
- No Shopify product or manufacturing order is created.

## Implementation checklist

- [ ] Invoke `.claude/skills/ui-ux-pro-max/SKILL.md` and follow its design guidance.
- [ ] Inspect complete Prisma schema and existing tenant extension before adding models.
- [ ] Add Prisma models and migration; apply migration and regenerate Prisma client.
- [ ] Add server-only agent provider adapter, reusing the existing provider configuration safely.
- [ ] Add tenant-scoped service layer and authorization checks.
- [ ] Add Agent Editor list/detail/version/test UI.
- [ ] Seed the Silver Boutique design agent per business/brand safely (idempotent).
- [ ] Add jewellery brief validation and structured output parser.
- [ ] Add audit logging and safe error handling.
- [ ] Update `DEPLOY.md` with exact environment/configuration and migration/redeploy steps.
- [ ] Run `npx tsc --noEmit`.
- [ ] Run full regression crawl: `cd /opt/node-tools && node test_regression.mjs`.
- [ ] Playwright: exercise agent CRUD/version/test flow and verify forbidden roles are blocked.
- [ ] Secret scan before commit; inspect every match.
- [ ] Open draft PR; do not merge or deploy without review and successful checks.


## Phase 2B runtime implementation

- Silver Boutique design brief and validated JSON output contract: src/lib/agents/silver-boutique-jewellery.ts.
- Server-side Anthropic/Gemini execution: src/lib/agents/run-silver-boutique-jewellery.ts.
- Authenticated API: src/app/api/creative/agent-studio/jewellery-design/route.ts.
- Workspace UI: src/app/(app)/creative/agent-studio/.

### Runtime controls
- Active staff session required; Creative Hub access checked on the server.
- Provider API keys remain server-side.
- Input is validated with Zod and provider output is schema-validated.
- Every design remains NEEDS_REVIEW until a jeweller approves it.
- No Shopify publishing, order creation, or manufacturing action is connected.

### Remaining work
1. Persist agent definitions, versions, test runs and audit events in tenant-scoped Prisma models.
2. Add reusable Agent Editor CRUD, version history and rollback.
3. Add automated validation, authorization and tenant-isolation tests.
4. Run TypeScript, production build, Playwright and the documented regression crawl.
5. Add a navigation entry and provider setup/deployment instructions.
6. Build Shopify publishing only as a separate approval-gated phase.
