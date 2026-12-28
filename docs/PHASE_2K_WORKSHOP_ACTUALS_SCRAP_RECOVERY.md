# Phase 2K — Jewellery Workshop Actuals, Scrap Recovery & Customer Design Intake

## Workshop actuals ledger
- Append-only WorkshopActualEntry model for metal used, gemstone used, labour, wastage, scrap recovery and other costs.
- Every entry is linked to a tenant-scoped manufacturing job and recording staff member.
- Captures measured quantity/unit, optional unit rate/amount, currency, evidence description/reference and occurrence timestamp.
- Scrap recovery is separately recorded in grams and does not erase gross consumption.
- Labour entries use hours. Unit validation for scrap and labour is enforced server-side.
- Owner/Admin/Manager/Craftsman can record workshop actuals; craftsmen are limited to assigned jobs. Only Owner/Admin/Accountant can enter financial rates/amounts or view financial values.
- Read API: GET /api/creative/product-pipeline/actuals?jobId=...
- Write API: POST /api/creative/product-pipeline/actuals.
- UI: Jewellery Workshop Actuals on /creative/product-pipeline.

## Customer design consultation
- Staff can capture a guest/customer name and contact, free-text description, a reference photo and/or voice note.
- Voice notes are transcribed through OpenAI audio transcription; uploaded reference photos are analysed with a vision-capable model.
- AI extracts a structured brief: jewellery type, centre stone, accent stones, metal, finish, style, setting, other details and explicit unknowns.
- Generates an approximate visual concept using gpt-image-1 and stores the output with the brief.
- Customer brief is persisted in JewelleryDesignBrief, with original text/transcript, uploaded media references, structured extraction, generated concept and approval status.
- Staff can mark a concept sent for customer approval and record customer approval after the customer has responded.
- Endpoints: GET/POST/PATCH /api/creative/product-pipeline/design-intake.
- UI: AI Jewellery Design Consultation on /creative/product-pipeline.
- Requires server-side OPENAI_API_KEY, audio transcription and image generation access.

## Approval and manufacturing boundary
- A concept marked CUSTOMER_APPROVED is locked against further status changes in this workflow; revisions should be captured as a new brief.
- This is staff-recorded approval status, not an authenticated customer signature or external customer portal.
- Customer approval does not create an Order, ProductDraft or ManufacturingJob. Staff must verify exact measurements, gemstone identity/certificate, metal purity, setting, feasibility and quotation separately before the existing approved design/product/manufacturing handoff.
- AI-generated images are approximate visual proposals, not CAD, scale drawings, certified gemstone identification or proof of manufacturability.

## Controls and verification
- No silent alteration of approved costing snapshots or material movements.
- Financial amounts are role-gated.
- No automatic price, Shopify, inventory or manufacturing status updates.
- Prisma validation, migration application, TypeScript, build, RBAC, file-upload security and staging tests remain outstanding.
