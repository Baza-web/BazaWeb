# Phase 2R — AI Sales Revenue Attribution, Commission & Conversion Intelligence Centre

## What is added
- Tenant-scoped sales attribution independent from Order.primaryStaffId (which remains the production/operations owner).
- Each order can receive one explicit SalesAttribution record with salesperson, revenue amount, currency, source, recording staff and timestamp. Attribution is unique per order and is not silently reassigned.
- WhatsApp quotation creation snapshots the assigned Sales conversation owner onto the quote when the phone number matches an assigned conversation in the same business.
- When a customer-accepted WhatsApp quote is converted to an order, the transaction creates an explicit attribution and, when a matching active commission rule exists, a pending CommissionEntry. The source conversation is linked when it can be matched.
- Manual attribution is available for eligible confirmed or later-stage orders that do not already have attribution. Cancelled and NEW_ORDER records cannot receive sales credit.
- Commission rules support a tenant-wide default or salesperson-specific rate, in a named currency. Salesperson-specific rules take precedence over the default.
- Commission percentage and amount are snapshotted at attribution time. Later rule changes do not recalculate historical entries.
- Commission workflow: PENDING → APPROVED → PAID, or VOID before payment. Approval and payment are separate actions; payment requires a reference. Paid entries cannot be voided through this workflow.
- Dashboard at `/whatsapp-sales/revenue`: attributed revenue by currency, staff enquiry/quote/conversion performance, attributed orders, commission pending/approved/paid, attribution queue and commission review.
- API at `/api/whatsapp-sales/revenue`.
- Links from Sales Intelligence dashboard.
- Migration: `20261228210000_sales_attribution_commissions`.

## Permissions
- Owner configures commission rules.
- Owner/Admin/Manager can attribute eligible orders; Managers are restricted to their own branch.
- Owner/Admin/Accountant approve commission and record payment.
- Sales staff can view their own attribution/commission records; financial management roles can view company-wide records.
- All reads and writes are business-scoped.

## Financial and reporting boundaries
- Order.orderValue has no currency field. Manual attribution therefore requires the user to enter both amount and currency; it does not infer an exchange rate.
- WhatsApp quote conversion uses the approved quote total and currency.
- Attributed revenue is booked order value for sales credit, not cash received, accounting-recognized revenue, gross profit or net profit.
- Commission is calculated on attributed order value, not collections. Do not pay until the business's own policy and payment status have been checked. Payment reference is an internal audit reference, not a bank integration or proof of settlement.
- No retroactive salesperson is inferred for legacy orders or quotes without an assigned conversation owner. Those orders require explicit manual attribution.
- Attribution is one-per-order. Correction/reassignment workflow is intentionally not included; use a controlled accounting/admin correction before altering credited records.
- This phase does not calculate commission on POS Sale records or split credit between multiple salespeople.
- Funnel metrics are counts of assigned WhatsApp conversations and associated WhatsApp quotes; they are not unique lead identities across phone-number changes or other channels.
- Revenue and commission totals are kept separate by currency.

## Verification
- Migration is committed but has not been applied.
- Prisma validation/generation, TypeScript, lint, production build, RBAC tests, transaction/concurrency tests and staging verification have not been run.
- No deployment, commission approval or payment action has been performed.
