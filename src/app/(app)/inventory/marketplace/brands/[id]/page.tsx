import Link from "next/link";
import { notFound } from "next/navigation";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { GemflowMark } from "@/components/GemflowLogo";
import { ArrowLeft } from "@/components/icons";
import { ShopLogo } from "@/components/market/ShopLogo";
import { requireSessionOrRedirect } from "@/lib/auth";
import { MAIN, ownShops } from "@/lib/brandShopAdmin";
import { inShop } from "@/lib/brandShops";
import { asCurrency, askingPrice } from "@/lib/currency";
import { db } from "@/lib/db";
import { itemVisibility } from "@/lib/itemVisibility";
import { stateWords } from "@/lib/marketOrderRules";
import { shopOrders } from "@/lib/marketOrders";
import { canRunShop } from "@/lib/myShop";
import { photoAt } from "@/lib/shopifyStones";
import { formatMoney } from "@/lib/utils";
import { saveBrandShop, setBrandShop } from "../actions";

export const metadata = { title: "Brand shop" };

const PAGE = "/inventory/marketplace/brands";
const AMBER = "rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900";

/** One shop, the way its owner would look at it: what is for sale, who ordered, how buyers see it. */
export default async function BrandShopPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ message?: string; error?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session)) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const [{ id }, { message, error }] = await Promise.all([params, searchParams]);
  const all = await ownShops(session.businessId);
  const shop = all.find((s) => s.id === id) ?? (await ownShops(session.businessId, id))[0];
  if (!shop) notFound();
  const main = shop.id === MAIN;

  const [business, orders, latest, shelves] = await Promise.all([
    db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { name: true, storefrontEnabled: true, marketStatus: true, practiceFilledAt: true } }),
    shopOrders(session.businessId, 5, shop.key.brandId),
    db.inventoryItem.findMany({
      where: { AND: [inShop(shop.key), { status: "IN_STOCK", quantity: { gt: 0 } }] },
      select: { id: true, name: true, images: true, visibility: true, sellingPrice: true, sellingPriceCurrency: true, priceCurrency: true },
      orderBy: [{ visibility: "desc" }, { createdAt: "desc" }],
      take: 8,
    }),
    db.shopifyShelf.findMany({ where: { brandId: shop.key.brandId }, select: { id: true, collectionTitle: true, active: true, problem: true, heldCount: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const now = new Date();
  const own = shop.key.brandId ? `brand=${shop.key.brandId}` : "brand=none";

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href={PAGE} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          <ArrowLeft size={14} aria-hidden="true" />
          Brand shops
        </Link>
        <div className="mt-1 flex items-center gap-4">
          <ShopLogo src={shop.logoUrl} size={72} fill={!main} />
          <div className="min-w-0">
            <h1 className="page-title [overflow-wrap:anywhere]">{shop.name}</h1>
            <p className="text-sm text-stone-600">{main ? "Your main shop: every piece whose brand has no shop of its own" : shop.on ? `A ${business.name} brand` : "This brand has no shop yet. Its pieces are in your main shop."}</p>
          </div>
        </div>
      </div>

      <nav aria-label="Your shops" className="flex flex-wrap gap-2">
        {all.filter((s) => s.on || s.id === shop.id).map((s) => (
          <Link key={s.id} href={`${PAGE}/${s.id}`} aria-current={s.id === shop.id ? "page" : undefined} className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-medium ${s.id === shop.id ? "border-ink-950 bg-ink-950 text-white" : "border-stone-300 bg-white text-stone-700 hover:border-stone-400"}`}>
            {s.name}
          </Link>
        ))}
      </nav>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error.slice(0, 300)}</p>}
      {message && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{message.slice(0, 300)}</p>}
      {business.practiceFilledAt ? (
        <p className={AMBER}>This is a practice account: its pieces are never shown to the public.</p>
      ) : !business.storefrontEnabled ? (
        <p className={AMBER}>Your public shop page is switched off, so buyers can&apos;t see any of your shops yet. An Owner can turn it on in <Link href="/settings" className="font-medium underline underline-offset-4">Settings</Link>.</p>
      ) : business.marketStatus !== "APPROVED" ? (
        <p className={AMBER}>Your shops are not open to buyers on the marketplace at the moment.</p>
      ) : (
        shop.on && shop.forSale === 0 && <p className={AMBER}>Nothing is for sale in this shop yet, so buyers don&apos;t see it in the list of shops.</p>
      )}

      {!shop.on ? (
        <form action={setBrandShop.bind(null, shop.id, true)}>
          <button type="submit" className="btn-primary min-h-[48px] w-full px-6 sm:w-auto">Open a shop for {shop.name}</button>
        </form>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3 text-center">
            {[["For sale", shop.forSale], ["In stock, not shown", shop.hidden], ["Orders waiting", shop.waiting]].map(([label, n]) => (
              <div key={label} className="card flex flex-col-reverse justify-end !px-2 !py-4">
                <dt className="text-sm text-stone-600">{label}</dt>
                <dd className="text-3xl font-semibold tabular-nums text-ink-900">{n}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-3">
            {shop.href && business.storefrontEnabled && business.marketStatus === "APPROVED" && !business.practiceFilledAt && (
              <a href={shop.href} target="_blank" rel="noopener noreferrer" className="btn-primary min-h-[44px]">See it as a buyer</a>
            )}
            <Link href={`/inventory/marketplace?${own}`} className="btn-secondary min-h-[44px]">Choose what buyers see</Link>
            <Link href={`/inventory/marketplace/shopify?new=1${main ? "" : `&brand=${shop.id}`}`} className="btn-secondary min-h-[44px]">Bring in from Shopify</Link>
          </div>

          <section aria-labelledby="orders">
            <div className="mb-3 flex items-baseline justify-between gap-4">
              <h2 id="orders" className="section-title">Orders</h2>
              {orders.length > 0 && <Link href={`/market-orders?${own}`} className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 hover:underline">All orders</Link>}
            </div>
            {orders.length === 0 ? (
              <p className="card text-sm text-stone-600">No orders in this shop yet.</p>
            ) : (
              <ul className="card divide-y divide-stone-100 !p-0">
                {orders.map((o) => (
                  <li key={o.id}>
                    <Link href={`/market-orders/${o.id}`} className="flex min-h-[56px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-stone-50">
                      <span className="min-w-0 font-medium text-ink-900 [overflow-wrap:anywhere]">{o.itemName}</span>
                      <span className="text-stone-600">{formatMoney(o.amount, asCurrency(o.currency))} · {stateWords(o, "SELLER", now).title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="pieces">
            <h2 id="pieces" className="section-title mb-3">Pieces</h2>
            {latest.length === 0 ? (
              <p className="card text-sm text-stone-600">
                {main ? "No pieces here at the moment." : <>No pieces yet. Bring in a collection from Shopify, or tick pieces on <Link href="/inventory/marketplace" className="font-medium text-brand-700 underline underline-offset-4">Marketplace</Link> and move them to this brand.</>}
              </p>
            ) : (
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {latest.map((i) => {
                  const price = askingPrice(i, session.currency);
                  return (
                    <li key={i.id}>
                      <Link href={`/inventory/${i.id}`} className="block text-sm hover:underline">
                        <span className="flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-stone-100 text-stone-400">
                          {i.images[0] ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={photoAt(i.images[0], 400)} alt="" loading="lazy" className="h-full w-full object-cover" />
                          ) : (
                            <GemflowMark size={28} />
                          )}
                        </span>
                        <span className="mt-2 line-clamp-2 block font-medium text-ink-900 [overflow-wrap:anywhere]">{i.name}</span>
                        <span className="block text-stone-600">{formatMoney(price.amount, price.currency)}</span>
                        {i.visibility !== "PUBLIC" && <span className="block text-stone-600">{itemVisibility(i.visibility).label}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {shelves.length > 0 && (
            <section aria-labelledby="shopify">
              <h2 id="shopify" className="section-title mb-3">From Shopify</h2>
              <ul className="card divide-y divide-stone-100 !p-0">
                {shelves.map((s) => (
                  <li key={s.id}>
                    <Link href={`/inventory/marketplace/shopify?shelf=${s.id}`} className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3 text-sm hover:bg-stone-50">
                      <span className="font-medium text-ink-900 [overflow-wrap:anywhere]">{s.collectionTitle}</span>
                      <span className={s.active && (s.problem || s.heldCount) ? "font-medium text-amber-800" : "text-stone-600"}>{!s.active ? "Paused" : s.problem || s.heldCount ? "Needs a look" : "Up to date"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card" aria-labelledby="face">
            <h2 id="face" className="section-title mb-3">How buyers see it</h2>
            {main ? (
              <p className="text-sm text-stone-600">Your main shop uses the name and logo of your business. Change them in <Link href="/settings" className="font-medium text-brand-700 underline underline-offset-4">Settings</Link>.</p>
            ) : (
              <FieldForm action={saveBrandShop.bind(null, shop.id)} submit="Save" pending="Saving…" className="space-y-4" buttonClassName="btn-primary min-h-[48px] w-full px-6 sm:w-auto">
                <div>
                  <label className="label" htmlFor="marketName">Name</label>
                  <input id="marketName" name="marketName" required maxLength={60} defaultValue={shop.name} autoComplete="off" className="input min-h-[44px] max-w-sm" aria-describedby="marketName-problem" />
                  <FieldError name="marketName" />
                </div>
                <div>
                  <label className="label" htmlFor="marketAbout">About this shop</label>
                  <textarea id="marketAbout" name="marketAbout" rows={4} maxLength={600} defaultValue={shop.about ?? ""} className="input" aria-describedby="marketAbout-help marketAbout-problem" />
                  <p id="marketAbout-help" className="mt-1 text-sm text-stone-600">A few sentences at the top of its page. You can leave it empty.</p>
                  <FieldError name="marketAbout" />
                </div>
                <div>
                  <label className="label" htmlFor="logo">{shop.logoUrl ? "Change the logo" : "Logo"}</label>
                  <input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="input min-h-[44px] max-w-sm" aria-describedby="logo-help logo-problem" />
                  <p id="logo-help" className="mt-1 text-sm text-stone-600">A square picture looks best. It fills the tile from edge to edge.</p>
                  <FieldError name="logo" />
                </div>
                {shop.logoUrl && (
                  <label className="flex min-h-[44px] items-center gap-3 text-sm text-ink-900">
                    <input type="checkbox" name="noLogo" className="h-5 w-5 shrink-0" />
                    Take the logo away
                  </label>
                )}
              </FieldForm>
            )}
          </section>

          {!main && (
            <details className="card">
              <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-ink-900">Close this shop</summary>
              <p className="mb-3 text-sm leading-relaxed text-stone-600">Its pieces move to your main shop, and links to this shop stop working. Its orders stay. You can open it again at the same address.</p>
              <form action={setBrandShop.bind(null, shop.id, false)}>
                <button type="submit" className="btn-secondary min-h-[44px]">Close the shop</button>
              </form>
            </details>
          )}
        </>
      )}
    </div>
  );
}
