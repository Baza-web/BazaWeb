# Phase 2L — Sell Anything Jewellery Consultant Integration

## Integration architecture
- Sell Anything remains the customer-facing consultation and approval portal, using its own repository, deployment, environment and PostgreSQL database.
- Baza ERP receives signed business events over HTTPS; it never reads Sell Anything's database.
- Sell Anything sends HMAC-SHA256 signed events for design.created and design.updated.
- ERP verifies X-Baza-Signature with SELL_ANYTHING_DESIGN_SHARED_SECRET and maps the event into the tenant-scoped JewelleryDesignBrief record.
- Idempotency uses the external consultation ID and unique (businessId, externalSourceId).
- ERP tenant and staff mapping are configured only by server environment: SELL_ANYTHING_DESIGN_BUSINESS_ID and SELL_ANYTHING_DESIGN_STAFF_ID.
- Endpoint: POST /api/integrations/sell-anything/jewellery-design.
- Sell Anything optional sender settings: BAZA_ERP_DESIGN_RECEIVER_URL and BAZA_ERP_DESIGN_SHARED_SECRET.
- ERP receiver settings: SELL_ANYTHING_DESIGN_SHARED_SECRET, SELL_ANYTHING_DESIGN_BUSINESS_ID, SELL_ANYTHING_DESIGN_STAFF_ID.

## Event payload
- External consultation ID and event ID.
- Provider slug, customer name/contact.
- Customer source text and voice transcript.
- Structured design brief, status and private customer portal URL.
- No image bytes or customer media are sent to ERP; the private review portal remains the media source.

## Governance
- The integration secret must be at least 32 characters, random and identical on both servers. Keep it server-side.
- The ERP event endpoint verifies the signature against the exact raw request body and rejects invalid signatures.
- Events are upserted within the configured business tenant; a configured active staff member is the audit creator.
- Customer approval remains visual-direction approval only. ERP manufacturing handoff still requires staff verification and the existing product approval workflow.
- No cross-database access, shared credentials, automatic quotation, Shopify publication, payment, inventory update or manufacturing release.
- Configure the mapping only after confirming the intended Silver Boutique ERP business and active integration staff account.
- Prisma validation, migration, typecheck, build, webhook signature tests and end-to-end preview test remain outstanding.
