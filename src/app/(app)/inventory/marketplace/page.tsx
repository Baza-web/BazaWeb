import Link from "next/link";
import type { ItemVisibility } from "@prisma/client";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canPublishItems } from "@/lib/rbac";
import { askingPrice, dealerPrice, type Price } from "@/lib/currency";
import { formatMoney } from "@/lib/utils";
import { ITEM_VISIBILITIES, PRICE_ON_REQUEST, itemVisibility } from "@/lib/itemVisibility";
import { photoAt } from "@/lib/shopifyStones";
import { GemflowMark } from "@/components/GemflowLogo";
import { ArrowLeft } from "@/components/icons";
import { setItemsVisibility } from "./actions";

const LIMIT = 300;

/**
 * Where an Owner or Admin picks which stones other people may see. Separate
 * from the inventory list on purpose: every row there starts ticked (for
 * printing), and one slip would publish the whole stock. Here nothing is
 * ticked until someone ticks it.
 */
const showPrice = (price: Price) => formatMoney(price.amount, price.currency);

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; q?: string; error?: string; message?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canPublishItems(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const { show: showParam, q, error, message } = await searchParams;
  const show = ITEM_VISIBILITIES.find((v) => v.value === showParam)?.value;
  const mine = { status: { not: "SOLD" as const } };

  const [items, counts, business, shelf] = await Promise.all([
    db.inventoryItem.findMany({
      where: {
        ...mine,
        ...(show ? { visibility: show } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" as const } },
                { sku: { contains: q, mode: "insensitive" as const } },
                { gemstoneType: { contains: q, mode: "insensitive" as const } },
              ],
            }
          : {}),
      },
      select: {
        id: true, sku: true, name: true, images: true, status: true, quantity: true, caratWeight: true, gemstoneType: true,
        marketBlockedNote: true, visibility: true, publicShowPrice: true, sellingPrice: true, tradePrice: true,
        priceCurrency: true, sellingPriceCurrency: true, tradePriceCurrency: true,
      },
      orderBy: { createdAt: "desc" },
      take: LIMIT,
    }),
    db.inventoryItem.groupBy({ by: ["visibility"], where: mine, _count: { _all: true } }),
    db.business.findUnique({ where: { id: session.businessId }, select: { storefrontEnabled: true, tradeApprovedAt: true, practiceFilledAt: true } }),
    db.shopifyShelf.findFirst({ select: { collectionTitle: true, active: true, problem: true, heldCount: true } }),
  ]);

  const countOf = (v: ItemVisibility) => counts.find((c) => c.visibility === v)?._count._all ?? 0;
  const total = ITEM_VISIBILITIES.reduce((sum, v) => sum + countOf(v.value), 0);
  const query = new URLSearchParams({ ...(show ? { show } : {}), ...(q ? { q } : {}) }).toString();
  const tabHref = (value?: string) => {
    const params = new URLSearchParams({ ...(value ? { show: value } : {}), ...(q ? { q } : {}) }).toString();
    return `/inventory/marketplace${params ? `?${params}` : ""}`;
  };

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <Link href="/inventory" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          <ArrowLeft size={14} aria-hidden="true" />
          Inventory
        </Link>
        <h1 className="page-title">Marketplace</h1>
        <p className="mt-1 text-sm text-stone-600">
          Choose which stones other people can see. <strong className="font-semibold text-ink-900">{countOf("PUBLIC")} of {total}</strong> are
          public. New stones stay private until you change them here.
        </p>
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{message}</p>}
      {business?.practiceFilledAt && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">This is a practice account: you can try the buttons, but its pieces are never shown to the public or to dealers.</p>
      )}
      {countOf("PUBLIC") > 0 && !business?.practiceFilledAt && !business?.storefrontEnabled && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Your public shop page is switched off, so nobody outside can see your public stones yet. An Owner can turn it on in Settings.
        </p>
      )}
      {countOf("TRADE") > 0 && !business?.practiceFilledAt && !business?.tradeApprovedAt && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Your business isn&apos;t an approved dealer yet, so other dealers can&apos;t see your trade stones.
        </p>
      )}

      <Link href="/inventory/marketplace/shopify" className="card flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 gap-y-1 !py-3 text-sm hover:border-stone-400">
        <span className="font-medium text-ink-900">{shelf ? `Shopify: ${shelf.collectionTitle}` : "Bring in a collection from Shopify"}</span>
        <span className={shelf && (shelf.problem || shelf.heldCount !== null) ? "font-medium text-amber-800" : "text-stone-600"}>
          {!shelf ? "It then stays up to date by itself" : !shelf.active ? "Paused" : shelf.heldCount !== null || shelf.problem ? "Needs a look" : "Follows your Shopify shop"}
        </span>
      </Link>

      <nav className="flex flex-wrap gap-2" aria-label="Show">
        {[{ value: undefined, label: "All", count: total }, ...ITEM_VISIBILITIES.map((v) => ({ value: v.value, label: v.label, count: countOf(v.value) }))].map(
          (tab) => (
            <Link
              key={tab.label}
              href={tabHref(tab.value)}
              aria-current={show === tab.value ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-medium ${
                show === tab.value ? "border-ink-950 bg-ink-950 text-white" : "border-stone-300 bg-white text-stone-700 hover:border-stone-400"
              }`}
            >
              {tab.label} ({tab.count})
            </Link>
          ),
        )}
      </nav>

      <form action="/inventory/marketplace" className="flex flex-wrap gap-2">
        {show && <input type="hidden" name="show" value={show} />}
        <input className="input min-h-[44px] max-w-xs" name="q" aria-label="Search by name, SKU or gemstone" placeholder="Name, SKU or gemstone" defaultValue={q} />
        <button type="submit" className="btn-secondary min-h-[44px]">Search</button>
      </form>

      {items.length === 0 ? (
        <p className="card text-sm text-stone-600">{q || show ? "Nothing matches here." : "No stock yet. Add an item in Inventory first."}</p>
      ) : (
        <form action={setItemsVisibility.bind(null, query)}>
          <ul className="card divide-y divide-stone-100 !p-0">
            {items.map((item) => {
              const current = itemVisibility(item.visibility);
              const hiddenNow = item.visibility !== "SHOP" && (item.status !== "IN_STOCK" || item.quantity < 1);
              return (
                <li key={item.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-stone-50 has-[:checked]:bg-brand-50">
                    <input type="checkbox" name="itemId" value={item.id} className="h-5 w-5 shrink-0 rounded border-stone-300" />
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-stone-100 text-stone-400">
                      {item.images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={photoAt(item.images[0], 100)} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <GemflowMark size={20} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink-900 [overflow-wrap:anywhere]">{item.name}</span>
                      <span className="block text-sm text-stone-600">
                        {[item.sku, item.gemstoneType, item.caratWeight ? `${item.caratWeight} ct` : null].filter(Boolean).join(" · ")}
                      </span>
                      {item.visibility !== "SHOP" && (
                        <span className="block text-sm text-stone-600">
                          {item.visibility === "PUBLIC" && <>Public: {item.publicShowPrice ? showPrice(askingPrice(item, session.currency)) : PRICE_ON_REQUEST} · </>}
                          Trade:{" "}
                          {dealerPrice(item, session.currency) !== null
                            ? showPrice(dealerPrice(item, session.currency)!)
                            : item.visibility === "PUBLIC" && item.publicShowPrice
                              ? "same as public"
                              : PRICE_ON_REQUEST}
                        </span>
                      )}
                      <span className="mt-1 block sm:hidden"><span className={`badge whitespace-nowrap ${current.badge}`}>{current.label}</span></span>
                      {item.marketBlockedNote !== null && <span className="block text-sm font-medium text-red-700 [overflow-wrap:anywhere]">Taken off the marketplace by GemLog OS: {item.marketBlockedNote}</span>}
                      {hiddenNow && <span className="block text-sm text-amber-800">Hidden until it is back in stock</span>}
                    </span>
                    <span className="hidden shrink-0 sm:block"><span className={`badge ${current.badge}`}>{current.label}</span></span>
                  </label>
                </li>
              );
            })}
          </ul>
          {items.length === LIMIT && <p className="mt-2 text-sm text-stone-600">Showing the newest {LIMIT}. Search to find older ones.</p>}
          <div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-2 rounded-t-xl border border-stone-200 bg-white p-3 shadow-card">
            <span className="w-full text-sm font-medium text-ink-900 sm:w-auto">Ticked items: who can see them?</span>
            {ITEM_VISIBILITIES.map((option) => (
              <button
                key={option.value}
                type="submit"
                name="visibility"
                value={option.value}
                className={`${option.value === "PUBLIC" ? "btn-primary" : "btn-secondary"} min-h-[44px] flex-1 sm:flex-none`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </form>
      )}
    </div>
  );
}
