import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canRecordSale } from "@/lib/rbac";
import { asCurrency, askingPrice } from "@/lib/currency";
import { ratesForBusiness } from "@/lib/exchangeRates";
import { rateNumbers } from "@/lib/rateMath";
import { scanCodesFor } from "@/lib/booths";
import { formatDate } from "@/lib/utils";
import { BoothSell } from "@/components/booths/BoothSell";
import { BackToBooth, boothOr404, NO_ACCESS, STONE_LINE_SELECT, stoneLine } from "../../shared";

/** The till at the booth: scan, agree the price, record, next customer. */
export default async function BoothSellPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) return NO_ACCESS;
  const booth = await boothOr404(session, (await params).id);
  if (booth.closedAt) redirect(`/inventory/booths/${booth.id}`);

  const [items, customers, taxRates, rateTable] = await Promise.all([
    db.inventoryItem.findMany({
      where: { boothStones: { some: { boothId: booth.id, status: "OUT" } }, status: "AT_BOOTH" },
      select: { ...STONE_LINE_SELECT, sellingPrice: true, priceCurrency: true, sellingPriceCurrency: true },
      orderBy: { sku: "asc" },
    }),
    db.customer.findMany({ where: { branchId: booth.branchId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.taxRate.findMany({ where: { enabled: true }, select: { id: true, name: true, rate: true }, orderBy: { name: "asc" } }),
    ratesForBusiness(session.businessId, session.currency),
  ]);
  const codes = await scanCodesFor(items.map((i) => i.id));

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <BackToBooth id={booth.id} name={booth.name} />
        <h1 className="page-title">Sell here</h1>
        <p className="text-sm text-stone-600">
          {items.length} {items.length === 1 ? "stone" : "stones"} at this booth.
        </p>
      </div>
      {/* Stays mounted when the last stone goes, so its "sold" message is still seen. */}
      <BoothSell
        boothId={booth.id}
        boothCurrency={asCurrency(booth.currency)}
        stones={items.map((i) => ({ id: i.id, sku: i.sku, name: i.name, line: stoneLine(i), codes: codes.get(i.id) ?? [], price: askingPrice(i, session.currency), sellingPrice: i.sellingPrice, quantity: i.quantity }))}
        customers={customers}
        taxRates={taxRates}
        rates={rateNumbers(rateTable)}
        ratesFrom={rateTable.day ? formatDate(rateTable.day) : null}
      />
      {items.length === 0 && (
        <p className="text-sm text-stone-600">
          Nothing is left to sell.{" "}
          <Link href={`/inventory/booths/${booth.id}`} className="font-medium text-brand-700 underline">
            Back to the booth
          </Link>
        </p>
      )}
    </div>
  );
}
