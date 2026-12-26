-- Invoices are numbered INV-0001, INV-0002, … per business. Invoices made before keep their number;
-- the count goes on after them: after as many sales as there are, or after the highest short number there is.
ALTER TABLE "Business" ADD COLUMN "lastInvoiceNumber" INTEGER NOT NULL DEFAULT 0;

UPDATE "Business" b
SET "lastInvoiceNumber" = s."last"
FROM (
  SELECT "businessId", GREATEST(COUNT(*), COALESCE(MAX(SUBSTRING("invoiceNumber" FROM '^INV-([0-9]{1,8})$')::INTEGER), 0))::INTEGER AS "last"
  FROM "Sale"
  GROUP BY "businessId"
) s
WHERE s."businessId" = b."id";
