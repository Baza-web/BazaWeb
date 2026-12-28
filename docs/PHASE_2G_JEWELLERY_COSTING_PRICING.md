# Phase 2G — Jewellery Costing, Pricing & Profitability

- Tenant-scoped, versioned costing snapshots attached to manufacturing jobs.
- Staff-entered metal type/purity, measured weight, rate per gram, gemstone purchase cost, labour hours/rate, overhead, wastage and other costs.
- Currency is explicit (defaults to LKR); no implicit FX conversion.
- Metal cost = weight × rate × (1 + wastage%). Unit cost = metal + gemstone + labour + overhead + other. Recommended unit price = unit cost ÷ (1 − target margin%).
- Each recalculation creates a new version. Cost source and effective date are retained.
- Owner/Admin/Accountant can view and create drafts. Owner/Admin approves; creator cannot approve own draft.
- Approval freezes a snapshot. Shopify price is never changed by this phase.

## Boundaries
- No live commodity-price feed, supplier-price inference, or FX conversion. Staff enter verified rates and cite source/date.
- Gemstone cost is total purchase cost for the job quantity.
- Taxes, discounts, payment fees and channel commissions are excluded.
- Shopify price updates remain a separate explicit Owner/Admin action.

Migration: 20261228120000_jewellery_costing_pricing. Validate schema, generate Prisma client, run TypeScript/build and staging tests before deployment.