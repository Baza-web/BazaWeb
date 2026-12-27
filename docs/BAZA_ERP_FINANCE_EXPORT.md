# Baza ERP → Sell Anything finance export

## What it does

The Accounting workspace includes a **Baza ERP → Group Finance Export** panel. An Owner, Admin, Manager or Accountant can choose a transaction date range and send a signed batch to the Sell Anything finance receiver.

The exporter is read-only. It sends:
- Sales invoices (one SALE record per sale).
- Actual received payments (one PAYMENT record per SalePayment).
- Recorded expenses (one EXPENSE record per expense).
- Optional current inventory valuation snapshot (one STOCK_VALUATION record per inventory item not marked SOLD).

Every record carries a stable external ID, occurrence date, branch/business-unit name, LKR amount in minor units, source status and a limited operational payload. Customer names, phone numbers, email addresses, staff credentials and inventory images are not exported.

Refunds are not exported: this Baza ERP schema has no dedicated refund transaction model. Sale totals and payments are separate record types and must not be added together as a single revenue figure. Stock valuation is a current point-in-time snapshot using quantity × current cost price; it is not a historical stock movement or cash-revenue event.

## Configuration

Set these variables on the Baza ERP server (Vercel project or VPS environment):

- `BAZA_ERP_FINANCE_RECEIVER_URL`: full HTTPS URL of Sell Anything's `/api/integrations/baza-erp/finance` endpoint.
- `BAZA_ERP_SHARED_SECRET`: random secret of at least 32 characters. It must exactly match the value configured on Sell Anything.

Generate a secret outside chat and store it only in the two server-side secret stores. Never commit it, expose it to the browser or include it in logs.

## Signature and receiver contract

The exporter signs the exact UTF-8 JSON body with HMAC-SHA256 over:

```text
<unix_timestamp>.<exact_raw_json_body>
```

It sends `x-baza-timestamp` and `x-baza-signature: sha256=<hex>`. The receiver enforces a five-minute timestamp window and validates the signature before parsing the payload.

The JSON includes independently calculated `controlTotals` grouped by record type, branch/business unit and currency. The receiver recomputes these totals from the submitted records and rejects the batch with HTTP 422 if any group count or amount differs. The verified control totals are retained with the received batch for administrator review.

Each batch is limited to 1,000 records and a payload under 950 KB. Stable source IDs let the receiver skip records already imported in earlier batches. A new stock snapshot uses snapshot-specific IDs so each snapshot remains distinct.

## Safe operating sequence

1. Configure the same shared secret on both applications and set the receiver URL.
2. Start with a narrow date range and include the stock snapshot only if required.
3. Generate and send a batch from Accounting.
4. Open Sell Anything → Admin → Baza ERP Finance Imports.
5. Verify the source control totals, compare source records and branch subtotals, then approve or reject with a review note.
6. Keep all imported data staged until accounting mappings and parallel-ledger reconciliation are formally approved.

This exporter does not post journals, recognize revenue, alter inventory, execute refunds or change Baza ERP records. Delivery success means the receiving endpoint accepted the signed batch; it does not mean the batch has been approved or posted.
