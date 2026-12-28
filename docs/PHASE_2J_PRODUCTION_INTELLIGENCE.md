# Phase 2J — Jewellery Production Intelligence & Profitability Dashboard

## Delivery
- Read-only endpoint: GET /api/creative/product-pipeline/intelligence.
- Workspace component: JewelleryProductionIntelligence on /creative/product-pipeline.
- Owner/Admin/Accountant financial access only; all reads tenant-scoped.
- Filters: manufacturing job creation date range, brand and assigned craftsman.
- KPIs: job count, completed count, in-production count, overdue count, completion rate, orders with delay records, recorded order value and estimated production cost.
- Brand and craftsman throughput panels; job register with status, deadline and delay-record count.
- Currency-bucketed material movement totals, using historical movement unit-cost snapshots.
- Only approved costing versions are used for estimated cost reporting.
- No writes, pricing changes, Shopify mutations or inventory changes.

## Data definitions and limitations
- Recorded order value is not labelled revenue/profit because this Order model does not identify the currency for orderValue.
- Estimated production cost is from the latest approved JewelleryCosting snapshot, not actual cost.
- Actual material costs are grouped by lot currency; mixed-currency jobs are not collapsed into an invented converted total.
- Delay count reflects recorded OrderDelay rows, not an inferred delay reason.
- Completion rate uses jobs in the filtered set.
- Labour cost, overhead, metal scrap recovery, actual wastage, actual gross margin and true net profit require further structured actuals and currency-aware revenue accounting.
- The dashboard is read-only and does not alter approved costings or prices.
- Prisma validation, TypeScript, build, role tests and staging checks must be run before production.
