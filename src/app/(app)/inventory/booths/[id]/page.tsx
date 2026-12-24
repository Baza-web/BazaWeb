import Link from "next/link";
import { ArrowUDownLeft, ClipboardText, Package, Receipt } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory, canRecordSale, canViewBooths } from "@/lib/rbac";
import { askingPrice, asCurrency } from "@/lib/currency";
import { totalsByCurrency } from "@/lib/boothMath";
import { dayInputValue } from "@/lib/custodyLabels";
import { formatDate, formatMoney } from "@/lib/utils";
import { BoothForm } from "@/components/booths/BoothForm";
import { ActionDisclosure, ConfirmNoteForm } from "@/components/custody/CustodyForms";
import { closeBooth, updateBooth } from "../actions";
import { BoothBadge, boothDays, boothOr404, NO_ACCESS, STONE_LINE_SELECT, stoneLine } from "../shared";

/** One booth: what is there, what sold and for how much, and what came back. */
export default async function BoothPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canViewBooths(session.roles)) return NO_ACCESS;
  const booth = await boothOr404(session, (await params).id);
  const canManage = canManageInventory(session.roles);
  const open = booth.closedAt === null;

  const [stones, sales] = await Promise.all([
    db.boothStone.findMany({
      where: { boothId: booth.id },
      include: { inventoryItem: { select: { ...STONE_LINE_SELECT, sellingPrice: true, priceCurrency: true, sellingPriceCurrency: true } } },
      orderBy: { inventoryItem: { sku: "asc" } },
    }),
    db.sale.findMany({
      where: { boothId: booth.id },
      include: { customer: { select: { name: true } }, items: { select: { quantity: true, inventoryItem: { select: { sku: true, name: true } } } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const here = stones.filter((s) => s.status === "OUT");
  const back = stones.filter((s) => s.status === "RETURNED");
  const soldPieces = sales.reduce((n, s) => n + s.items.reduce((m, i) => m + i.quantity, 0), 0);
  const totals = totalsByCurrency(sales, session.currency);
  const book = asCurrency(session.currency);

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <p className="flex items-center gap-2">
          <Link href="/inventory/booths" className="text-sm font-medium text-brand-700 hover:underline">
            Booths
          </Link>
          <BoothBadge closed={!open} />
        </p>
        <h1 className="page-title">{booth.name}</h1>
        <p className="text-sm text-stone-600">{[booth.place, boothDays(booth), `stones from ${booth.branch.name}`].filter(Boolean).join(" · ")}</p>
        {booth.notes && <p className="mt-1 whitespace-pre-line text-sm text-stone-600">{booth.notes}</p>}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {open && canRecordSale(session.roles) && here.length > 0 && (
          <Link href={`/inventory/booths/${booth.id}/sell`} className="btn-primary col-span-2 min-h-[48px] text-base sm:px-6">
            <Receipt size={18} aria-hidden="true" />
            Sell here
          </Link>
        )}
        {open && canManage && (
          <Link href={`/inventory/booths/${booth.id}/take`} className={`${here.length ? "btn-secondary" : "btn-primary"} min-h-[48px]`}>
            <Package size={18} aria-hidden="true" />
            Take stones
          </Link>
        )}
        {open && canManage && here.length > 0 && (
          <Link href={`/inventory/booths/${booth.id}/back`} className="btn-secondary min-h-[48px]">
            <ArrowUDownLeft size={18} aria-hidden="true" />
            Bring stones back
          </Link>
        )}
        {here.length > 0 && (
          <Link href={`/inventory/booths/${booth.id}/list`} className="btn-secondary min-h-[48px]">
            <ClipboardText size={18} aria-hidden="true" />
            Packing list
          </Link>
        )}
      </div>

      <dl className="grid grid-cols-3 gap-2 sm:gap-3">
        {[
          ["At the booth", here.length],
          ["Pieces sold", soldPieces],
          ["Brought back", back.length],
        ].map(([label, n]) => (
          <div key={label} className="card !p-3 sm:!p-4">
            <dt className="text-xs text-stone-600 sm:text-sm">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-ink-900">{n}</dd>
          </div>
        ))}
      </dl>

      <section className="card" aria-labelledby="booth-sold">
        <h2 id="booth-sold" className="section-title">
          Sold
        </h2>
        {sales.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Nothing sold here yet.</p>
        ) : (
          <>
            <ul className="mt-2 space-y-1">
              {totals.map((t) => (
                <li key={t.currency} className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-lg font-semibold tabular-nums text-ink-900">{formatMoney(t.charged, t.currency)}</span>
                  <span className="text-sm text-stone-600">
                    {t.sales} {t.sales === 1 ? "sale" : "sales"}
                    {t.paid < t.charged && `, ${formatMoney(t.charged - t.paid, t.currency)} still to be paid`}
                  </span>
                </li>
              ))}
            </ul>
            {(totals.length > 1 || totals[0].currency !== book) && (
              <p className="mt-1 text-sm text-stone-600">{formatMoney(sales.reduce((n, s) => n + s.total, 0), book)} altogether in your books.</p>
            )}
            <ul className="mt-3 divide-y divide-stone-100 border-t border-stone-100">
              {sales.map((s) => (
                <li key={s.id}>
                  <Link href={`/sales/${s.id}`} className="flex min-h-[56px] items-center justify-between gap-3 py-2 hover:bg-stone-50">
                    <span className="min-w-0">
                      <span className="block font-medium text-ink-900">{s.items.map((i) => `${i.inventoryItem.sku} ${i.inventoryItem.name}${i.quantity > 1 ? ` × ${i.quantity}` : ""}`).join(", ")}</span>
                      <span className="block text-sm text-stone-600">
                        {s.customer?.name ?? "Walk-in customer"} · {formatDate(s.createdAt)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right font-medium tabular-nums text-ink-900">
                      {s.currency && s.totalInCurrency !== null ? formatMoney(s.totalInCurrency, asCurrency(s.currency)) : formatMoney(s.total, book)}
                      {s.paymentStatus !== "PAID" && <span className="block text-xs font-normal text-amber-800">{s.paymentStatus === "PARTIAL" ? "Part paid" : "Not paid"}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {[
        { title: "At the booth", rows: here, empty: stones.length === 0 ? "No stones here yet. Take some from the shop first." : "Every stone was sold or brought back." },
        { title: "Brought back", rows: back, empty: null },
      ].map(({ title, rows, empty }) =>
        rows.length === 0 && !empty ? null : (
          <section key={title} className="card" aria-label={title}>
            <h2 className="section-title">
              {title} <span className="font-normal text-stone-600">({rows.length})</span>
            </h2>
            {rows.length === 0 ? (
              <p className="mt-2 text-sm text-stone-600">{empty}</p>
            ) : (
              <ul className="mt-2 divide-y divide-stone-100">
                {rows.map(({ id, inventoryItem: item }) => {
                  const price = askingPrice(item, book);
                  return (
                    <li key={id}>
                      <Link href={`/inventory/${item.id}`} className="flex min-h-[56px] items-center justify-between gap-3 py-2 hover:bg-stone-50">
                        <span className="min-w-0">
                          <span className="block font-medium text-ink-900">{item.name}</span>
                          <span className="block text-sm text-stone-600">{[item.sku, stoneLine(item)].filter(Boolean).join(" · ")}</span>
                        </span>
                        <span className="shrink-0 text-sm tabular-nums text-ink-900">{formatMoney(price.amount, price.currency)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ),
      )}

      {open && canManage && (
        <div className="space-y-2">
          <ActionDisclosure label="Change the booth's details">
            <BoothForm
              action={updateBooth.bind(null, booth.id)}
              branches={[]}
              values={{
                name: booth.name,
                place: booth.place,
                currency: booth.currency,
                startsOn: booth.startsOn ? dayInputValue(booth.startsOn) : "",
                endsOn: booth.endsOn ? dayInputValue(booth.endsOn) : "",
                notes: booth.notes,
              }}
            />
          </ActionDisclosure>
          <ActionDisclosure label="Close this booth">
            {here.length > 0 ? (
              <p className="text-sm text-stone-600">
                {here.length} {here.length === 1 ? "stone is" : "stones are"} still at the booth. Count {here.length === 1 ? "it" : "them"} back in first. If a stone is missing, leave the booth open so it stays on
                this list.
              </p>
            ) : (
              <ConfirmNoteForm
                action={closeBooth.bind(null, booth.id)}
                help="Every stone is sold or back. Closing keeps the sales and the lists, but nothing more can be taken or sold here."
                confirmMessage={`Close ${booth.name}?`}
                submitLabel="Close booth"
                noteLabel="Note (optional)"
              />
            )}
          </ActionDisclosure>
        </div>
      )}
    </div>
  );
}
