# Phase 2I — Automatic Material Costing & Workshop Reconciliation

- Read-only reconciliation endpoint: GET /api/creative/product-pipeline/reconciliation.
- Owner/Admin/Accountant only. Tenant-scoped to the signed-in business.
- Reads manufacturing-job-linked material movements and immutable unit-cost snapshots.
- Groups values by lot currency; no currency conversion is invented.
- Consumption and adjustment-out are treated as material issued; returns and adjustment-in reduce net material cost. Receipt movements are excluded from job cost.
- Compares net material movement value to the latest costing snapshot only when there is exactly one actual currency matching the estimate currency.
- Exposes job, order, brand, craftsman, movement, lot, quantity, unit-cost and variance data in the reconciliation UI.
- This is a material-cost reconciliation, not full actual production cost/profit: labour, overhead, explicit wastage/scrap recovery and non-material actual costs remain outside the calculation.
- No automatic mutation of JewelleryCosting, order price, Shopify, or inventory lots occurs. Human review is required before any accounting or price adjustment.
- UI embedded in /creative/product-pipeline.

## Important accounting interpretation
- Movement rows are append-only evidence. Existing RETURN and ADJUSTMENT_IN semantics reduce job consumption only when linked to the same manufacturing job.
- Material lot unitCost is snapshotted on each movement, so later supplier price changes do not rewrite historical material issue value.
- Estimated total cost is shown alongside net actual material cost as context; variance is deliberately labelled non-comparable unless currencies match. Do not interpret material-only variance as final profit.
- Prisma migration not required for this read-only phase. Run Prisma validation, TypeScript, build, permission and staging tests before production.
