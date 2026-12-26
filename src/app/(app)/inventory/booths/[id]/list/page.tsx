import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canViewBooths } from "@/lib/rbac";
import { askingPrice } from "@/lib/currency";
import { validCertificatesByItem } from "@/lib/gemlabViews";
import { formatDate, formatMoney, round2 } from "@/lib/utils";
import { PrintButton } from "@/components/PrintButton";
import { BackToBooth, boothDays, boothOr404, NO_ACCESS } from "../../shared";

/** A paper list of what is at the booth, to travel with the stones or hand to customs. Prices only when asked for. */
export default async function PackingListPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ prices?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canViewBooths(session.roles)) return NO_ACCESS;
  const booth = await boothOr404(session, (await params).id);
  const prices = (await searchParams).prices === "1";

  const [items, business] = await Promise.all([
    db.inventoryItem.findMany({ where: { status: "AT_BOOTH", boothStones: { some: { boothId: booth.id, status: "OUT" } } }, orderBy: { sku: "asc" } }),
    db.business.findUnique({ where: { id: session.businessId }, select: { name: true } }),
  ]);
  const certificates = await validCertificatesByItem(session.businessId, items.map((i) => i.id));
  const pieces = items.reduce((n, i) => n + i.quantity, 0);
  const carats = round2(items.reduce((n, i) => n + (i.caratWeight ?? 0) * i.quantity, 0));
  const totals = new Map<string, { amount: number; currency: ReturnType<typeof askingPrice>["currency"] }>();
  for (const item of items) {
    const { amount, currency } = askingPrice(item, session.currency);
    totals.set(currency, { currency, amount: round2((totals.get(currency)?.amount ?? 0) + amount * item.quantity) });
  }

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2 print:hidden">
        <BackToBooth id={booth.id} name={booth.name} />
        <div className="flex gap-2">
          <Link href={`/inventory/booths/${booth.id}/list${prices ? "" : "?prices=1"}`} className="btn-secondary min-h-[44px]">
            {prices ? "Hide prices" : "Show prices"}
          </Link>
          <PrintButton />
        </div>
      </div>
      <div className="card print:border-0 print:p-0 print:shadow-none">
        <h1 className="page-title">Packing list</h1>
        <p className="font-medium text-ink-900">{business?.name}</p>
        <p className="text-sm text-stone-600">{[booth.name, booth.place, boothDays(booth)].filter(Boolean).join(" · ")}</p>
        <p className="text-sm text-stone-600">
          {formatDate(new Date())} · {items.length} stock numbers, {pieces} {pieces === 1 ? "piece" : "pieces"}, {carats} ct
        </p>
        <div className="phone-rows mt-3 overflow-x-auto max-sm:!mx-0 max-sm:!px-0 print:overflow-visible">
          <table className="table-base text-sm [&_td]:!px-2 [&_th]:!px-2 print:text-xs">
            <thead>
              <tr>
                <th scope="col">Stock no</th>
                <th scope="col">Description</th>
                <th scope="col">Carats</th>
                <th scope="col">Measurements</th>
                <th scope="col">Pieces</th>
                <th scope="col">Certificate</th>
                {prices && <th scope="col">Asking price</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const price = askingPrice(i, session.currency);
                return (
                  <tr key={i.id} data-print-row>
                    <td className="p-hide whitespace-nowrap font-medium">{i.sku}</td>
                    <td className="p-main">
                      <span className="max-sm:font-medium">{i.name}</span>
                      <span className="mt-0.5 block text-[13px] text-stone-600 [overflow-wrap:anywhere] sm:hidden print:hidden">{[i.sku, i.quantity === 1 ? "1 piece" : `${i.quantity} pieces`, i.dimensionsMm && `${i.dimensionsMm} mm`].filter(Boolean).join(" · ")}</span>
                      <span className="block text-xs text-stone-600">{[i.gemstoneType, i.cut, i.color, i.origin, i.treatment, i.metalType].filter(Boolean).join(", ")}</span>
                    </td>
                    <td className={i.caratWeight ? "p-end max-sm:font-semibold" : "p-hide"}>{i.caratWeight ?? "—"}<span className="sm:hidden print:hidden"> ct</span></td>
                    <td className="p-hide">{i.dimensionsMm ?? "—"}</td>
                    <td className="p-hide">{i.quantity}</td>
                    <td className="p-hide">{(certificates.get(i.id) ?? []).map((c) => `${c.laboratoryName} ${c.certificateNumber}`).join(", ") || i.certification || "—"}</td>
                    {prices && <td className="p-end whitespace-nowrap">{formatMoney(price.amount, price.currency)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {items.length === 0 && <p className="py-4 text-sm text-stone-600">No stones are at this booth.</p>}
        {prices && items.length > 0 && (
          <p className="mt-3 text-right text-sm font-medium text-ink-900">Total asking price: {[...totals.values()].map((t) => formatMoney(t.amount, t.currency)).join(" + ")}</p>
        )}
      </div>
    </div>
  );
}
