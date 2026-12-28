# Phase 2H — Jewellery Materials, Inventory & Supplier Integration

- Reuses the existing tenant-scoped Supplier, Branch and PurchaseOrder records; no second supplier directory or replacement stock catalog is introduced.
- JewelleryMaterialLot records material receipts by lot, supplier, branch, optional purchase order/line, unit, quantity, currency, unit cost, and source evidence.
- JewelleryMaterialMovement is an append-only ledger for receipt, consumption, return and controlled stock adjustments.
- Stock quantity updates and movement ledger writes occur in one database transaction. Decreases use a guarded conditional update to prevent negative stock under concurrent requests.
- Material consumption is linked to a manufacturing job. Craftsmen can consume only against jobs assigned to them; purchasing roles manage receipts, returns and adjustments.
- Cost/supplier lot visibility is restricted to Owner/Admin/Accountant.
- Every lot preserves supplier cost and currency as received; no silent FX conversion or commodity-price assumptions.

## Current limits
- Receiving a lot can reference an existing purchase order and line, but this phase does not auto-mark a purchase order as received or reconcile supplier invoices/payments.
- Existing general InventoryItem quantity is intentionally not mutated: it represents sellable finished goods, whereas these records track raw materials.
- Consumption movements preserve cost snapshots; automatic weighted-average/FIFO costing roll-up into Phase 2G is the next integration step.
- No live supplier API or commodity market feed is assumed.

Migration: 20261228130000_jewellery_material_lots_movements. Run Prisma validation, generation, TypeScript/build and concurrency/staging tests before production.
