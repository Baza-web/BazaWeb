# Phase 2F — Jewellery Production & Manufacturing Handoff

## Purpose
Connect approved AI jewellery concepts and product listings to the existing Baza Orders Handling workflow and workshop production lifecycle.

## Workflow
1. A product listing and its source visual must both be APPROVED in the Phase 2C Approval Centre.
2. An authorized staff member selects an active CRAFTSMAN in the same business, enters a deadline and quantity, and records any known planning estimates.
3. The system creates a normal Baza Order and a linked ManufacturingJob in one database transaction.
4. The assigned craftsman reviews the concept specification, confirms dimensions/tolerances, metal, gemstone and construction feasibility, and explicitly moves it to READY_FOR_WORKSHOP.
5. Production status progresses through IN_PROGRESS and QUALITY_CHECK. Revision and hold states are supported.
6. Owner/Admin alone can sign off QC_PASSED and mark the job COMPLETED.
7. The job has an A4 printable specification sheet containing the approved reference image, confirmed facts, estimates, craftsman verification checklist and QC checklist.

## Data and integrations
- New Prisma model: ManufacturingJob.
- New enum: ManufacturingJobStatus.
- ManufacturingJob has a unique ProductDraft and Order relation.
- Creates an Order in the existing Orders Handling module with status history.
- Stores immutable-at-creation specification snapshot and separate estimated/actual material JSON fields.
- Migration: `20261228110000_jewellery_manufacturing_handoff`.
- API: `GET/POST /api/creative/product-pipeline/manufacturing`.
- API: `PATCH /api/creative/product-pipeline/manufacturing/[jobId]`.
- UI: embedded in `/creative/product-pipeline`.
- Printable A4 sheet: `/creative/product-pipeline/manufacturing/[jobId]/print`.

## Estimates and production safety
- Metal type, purity, weight, gemstone type/carat and labour hours are optional staff-entered planning estimates.
- No AI-generated CAD, stone dimensions, metal weight, costing, tolerances or manufacturability claims are treated as authoritative.
- Craftsman must verify design feasibility before production.
- QC checklist requires every item checked before QC_PASSED.
- Only Owner/Admin can pass final QC and complete the manufacturing job.
- Workshop lifecycle is linked to the existing Order statuses and status history.
- The A4 sheet is a reference/specification snapshot, not a certified engineering drawing or CAD file.

## Permissions
- Creating a workshop handoff is limited to roles allowed to manage custom orders.
- Assignment is restricted to active Craftsman staff in the same business.
- Craftsmen can view/update only their own assigned jobs unless their role also grants order management access.
- Owner/Admin final QC and completion checks are enforced server-side.

## Deployment / verification
- Apply Phase 2C, Phase 2E and Phase 2F migrations in order before enabling this workflow.
- Run Prisma validate/generate, TypeScript, build, Playwright role/tenant tests, and the complete regression crawl.
- Test order creation and workshop status changes in a staging database before production.
