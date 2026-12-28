# Phase 2K — Jewellery Workshop Actuals & Scrap Recovery

## Workshop actuals ledger
- Append-only WorkshopActualEntry model for metal used, gemstone used, labour, wastage, scrap recovery and other costs.
- Every entry is linked to a tenant-scoped manufacturing job and recording staff member.
- Captures measured quantity/unit, optional unit rate/amount, currency, evidence description/reference and occurrence timestamp.
- Scrap recovery is separately recorded in grams and does not erase gross consumption.
- Labour entries use hours. Unit validation for scrap and labour is enforced server-side.
- Owner/Admin/Manager/Craftsman can record assigned workshop actuals; craftsman is restricted to own assigned jobs. Only Owner/Admin/Accountant can enter financial unit rates and amounts or view financial values.
- Read API: GET /api/creative/product-pipeline/actuals?jobId=...
- Write API: POST /api/creative/product-pipeline/actuals.
- UI: /creative/product-pipeline.

## Customer design brief workflow
The design intake workflow is the next connected capability in this phase: staff should capture a guest's text brief, reference photo and voice recording; voice is transcribed, reference images are interpreted, a structured jewellery brief is created and an AI concept visual is generated for customer review. A customer-approved concept must still be translated into verified dimensions/materials and a separate approved product/manufacturing handoff. AI visuals are not CAD or a guarantee of manufacturability.

## Controls
- No silent alteration of approved costing snapshots or material movements.
- Financial amounts are role-gated.
- No automatic price, Shopify, inventory or manufacturing status updates.
- Prisma validation, TypeScript, build, RBAC, file-upload security and staging tests remain outstanding.
