# Phase 3C — AI Marketing Attribution, Revenue Reconciliation & Predictive Growth Intelligence

## Delivered
- Added `MarketingRevenueReconciliation` to create an auditable manager-reviewed link between an imported Shopify order and an ERP Sale or Order.
- Added `MarketingAttributionCredit` for first-touch, last-touch and linear allocation of verified revenue to verified customer campaign touchpoints recorded within 30 days before the ERP sale.
- Added `MarketingGrowthForecast` forecast snapshots.
- API: `/api/customer-campaigns/reconciliation` (manager GET/POST) and `/api/customer-campaigns/forecast` (manager GET/POST).
- UI: `/customer-campaigns/reconciliation`; linked from the Growth Command Centre.
- Growth Command Centre API now exposes confirmed ERP revenue, recorded paid amount, inventory-cost gross-profit estimates and attribution-credit aggregates by currency.
- Reconciliation is idempotent by tenant + source + external order reference. Each imported Shopify order can be linked once to an ERP sale or order.
- Sale matching records ERP total and amount paid separately. Gross-profit estimate uses SaleItem priceEach less InventoryItem costPrice, multiplied by quantity.
- Forecast uses a weighted run-rate (70% trailing 7-day daily average, 30% trailing 30-day daily average) for spend and confirmed ERP revenue, over 7–90 days. Confidence label reflects available import and reconciliation sample counts.

## Important financial boundaries
- The ERP Sale model does not store currency. A manager must explicitly verify that the imported Shopify order currency matches the ERP sale currency before linking; the app cannot validate currency equivalence automatically.
- Sale gross profit is only an inventory-cost estimate. It excludes labour, production overhead, packaging, shipping, payment fees, marketing cost allocation and other costs not represented by SaleItem inventory cost.
- Orders without a related Sale can be linked using Order.orderValue, but paid amount and gross profit remain zero/unknown; this is not cash-reconciled revenue.
- Imported Shopify current order total is not proof of settlement. ERP Sale.amountPaid is shown separately; the phase does not automatically link Shopify payment transactions, refunds or chargebacks.
- Attribution credit uses verified MarketingAttributionTouchpoint rows for the same customer, within a 30-day lookback. It is descriptive credit, not causal incrementality. First/last/linear model results are only as complete as recorded touchpoints.
- Only Shopify order imports are available for reconciliation in this workspace. Meta/Google platform conversion values remain platform-reported and must not be added to verified ERP revenue.
- Forecasts are descriptive weighted run-rates, not a trained machine-learning model, confidence interval, causal projection or guarantee. Forecast revenue uses confirmed reconciliations only; sparse data receives VERY LOW confidence.
- No automatic budget execution, campaign changes or external writes.

## Deployment / verification
- Migration: `20261228310000_marketing_revenue_reconciliation_forecasting`.
- Apply migrations and regenerate Prisma Client before deploying.
- This change has not been run through Prisma validation/generation, TypeScript, lint, build, integration tests or staging. Provider accounts were not used. No production data was changed.
