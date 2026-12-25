import type { Price } from "@/lib/currency";
import { approxPrice, type ViewerMoney } from "@/lib/viewerCurrency";
import { formatApprox, formatMoney } from "@/lib/utils";

/** The seller's own price, with the visitor's currency beside it marked "approx." — only the first is a price anyone can hold the seller to. */
export function PublicPrice({ price, viewer, from = false }: { price: Price; viewer: ViewerMoney; from?: boolean }) {
  const approx = approxPrice(price, viewer);
  return (
    <>
      {from && "From "}
      {formatMoney(price.amount, price.currency)}
      {approx && <span className="block text-[13px] font-normal tracking-normal opacity-80">approx. {formatApprox(approx.amount, approx.currency)}</span>}
    </>
  );
}
