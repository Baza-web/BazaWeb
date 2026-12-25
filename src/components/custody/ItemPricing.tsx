import { canOpen } from "@/lib/tools";
import Link from "next/link";
import { Scales, Tag, TrendUp, TrendDown } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import type { ActiveSession } from "@/lib/auth";
import { canManagePriceCode, canViewCost, canViewSellingPrice } from "@/lib/rbac";
import { askingPrice } from "@/lib/currency";
import { formatMoney } from "@/lib/utils";
import { encodePriceCode, marginPercent, pricePerCarat } from "@/lib/priceCode";

/**
 * Per-carat prices, margin and the coded cost for one item.
 *
 * - Cost per carat and margin: only roles that may see cost.
 * - Selling price per carat: only roles that may see selling prices.
 * - Coded cost: everyone who can open the item — that is the point of a
 *   price code. The code word itself never leaves the server here.
 *
 * Renders nothing when there is nothing to show (no carat weight and no
 * price code set).
 */
export async function ItemPricing({
  item,
  session,
}: {
  item: { id: string; costPrice: number; sellingPrice: number; priceCurrency: string | null; sellingPriceCurrency: number | null; caratWeight: number | null };
  session: ActiveSession;
}) {
  const [business, consignment] = await Promise.all([
    db.business.findUnique({ where: { id: session.businessId }, select: { priceCodeWord: true } }),
    db.consignmentIn.findUnique({ where: { itemId: item.id }, select: { agreedPrice: true } }),
  ]);
  // A consigned stone has no cost until its agreed price is entered — showing "0" would be wrong.
  const costKnown = !consignment || consignment.agreedPrice !== null;
  const seeCost = canViewCost(session.roles);
  const seeSelling = canViewSellingPrice(session.roles);
  const manageCode = canManagePriceCode(session.roles) && canOpen(session.tools, "/inventory/price-code");

  const costPerCt = seeCost && costKnown ? pricePerCarat(item.costPrice, item.caratWeight) : null;
  const asking = askingPrice(item, session.currency);
  const sellPerCt = seeSelling ? pricePerCarat(asking.amount, item.caratWeight) : null;
  const margin = seeCost && seeSelling && costKnown ? marginPercent(item.costPrice, item.sellingPrice) : null;
  const code = costKnown ? encodePriceCode(item.costPrice, business?.priceCodeWord) : null;

  if (costPerCt === null && sellPerCt === null && margin === null && code === null) return null;
  const hasCarat = costPerCt !== null || sellPerCt !== null;

  return (
    <section className="card space-y-3" aria-labelledby="item-pricing">
      <h2 id="item-pricing" className="flex items-center gap-2 text-sm font-medium text-stone-600">
        {hasCarat ? <Scales size={16} aria-hidden="true" /> : <Tag size={16} aria-hidden="true" />}
        {hasCarat ? "Price per carat" : "Price code"}
      </h2>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {costPerCt !== null && (
          <div>
            <dt className="text-xs text-stone-500">Cost per carat</dt>
            <dd className="font-medium tabular-nums">{formatMoney(costPerCt, session.currency)}</dd>
          </div>
        )}
        {sellPerCt !== null && (
          <div>
            <dt className="text-xs text-stone-500">Selling price per carat</dt>
            <dd className="font-medium tabular-nums">{formatMoney(sellPerCt, asking.currency)}</dd>
          </div>
        )}
        {margin !== null && (
          <div>
            <dt className="text-xs text-stone-500">Margin</dt>
            <dd className={`flex items-center gap-1 font-medium tabular-nums ${margin < 0 ? "text-red-700" : ""}`}>
              {margin < 0 ? <TrendDown size={16} weight="bold" aria-hidden="true" /> : <TrendUp size={16} weight="bold" aria-hidden="true" />}
              {margin}%
            </dd>
            <dd className="text-xs text-stone-500">{margin < 0 ? "Priced below cost" : "of the selling price"}</dd>
          </div>
        )}
        {code !== null && (
          <div>
            <dt className="text-xs text-stone-500">Cost in price code</dt>
            <dd className="font-mono text-lg font-semibold tracking-widest text-ink-900">{code}</dd>
            <dd className="text-xs text-stone-500">For the tag or packet</dd>
          </div>
        )}
      </dl>
      {manageCode && (
        <p className="text-xs text-stone-500 print:hidden">
          {business?.priceCodeWord ? (
            <Link href="/inventory/price-code" className="font-medium text-brand-700 hover:underline">
              Price code settings
            </Link>
          ) : (
            <>
              No price code is set, so no coded cost is shown.{" "}
              <Link href="/inventory/price-code" className="font-medium text-brand-700 hover:underline">
                Set a price code
              </Link>
            </>
          )}
        </p>
      )}
    </section>
  );
}
