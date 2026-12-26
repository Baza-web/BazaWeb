import "server-only";
import type { TxClient } from "./db";

/** INV-0001, INV-0002, … as printed on the invoice. */
export const invoiceLabel = (n: number) => `INV-${String(n).padStart(4, "0")}`;

/**
 * The next invoice number of this business. Take it first in the sale's own
 * transaction: a sale that fails gives its number back, two sales at the same
 * moment wait for each other, and a number is never used twice, also not after
 * a sale is deleted.
 */
export async function nextInvoiceNumber(tx: TxClient, businessId: string): Promise<string> {
  const { lastInvoiceNumber } = await tx.business.update({ where: { id: businessId }, data: { lastInvoiceNumber: { increment: 1 } }, select: { lastInvoiceNumber: true } });
  return invoiceLabel(lastInvoiceNumber);
}
