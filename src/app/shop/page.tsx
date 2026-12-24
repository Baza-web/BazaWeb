import Link from "next/link";
import { unscopedDb } from "@/lib/db";
import { askingPrice } from "@/lib/currency";
import { viewerMoney } from "@/lib/viewerCurrency";
import { PublicPrice } from "@/components/PublicPrice";
import { ViewerCurrencySwitch } from "@/components/ViewerCurrencySwitch";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { resolveStorefrontBusiness } from "@/lib/storefront";
import { GemflowMark } from "@/components/GemflowLogo";
import { SealCheck } from "@/components/icons";
import { publicCertificatesForItems } from "@/lib/gemlabPublic";
import { gemDetailLine } from "@/lib/gemDetails";

function titleCase(value: string) {
  return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ");
}

export default async function StorefrontPage() {
  const business = await resolveStorefrontBusiness();

  if (!business) {
    return (
      <main className="mx-auto max-w-md px-5 py-16 text-center">
        <h1 className="text-lg font-semibold text-ink-900">This storefront isn&apos;t available</h1>
        <p className="mt-2 text-sm text-stone-500">It may not be set up yet, or this link is incorrect.</p>
      </main>
    );
  }

  // Unscoped (no session on this public route) but explicitly filtered to
  // this one resolved business — same reasoning as the public QR scan route.
  const items = await unscopedDb.inventoryItem.findMany({
    where: { businessId: business.id, visibility: "PUBLIC", status: "IN_STOCK", quantity: { gt: 0 } },
    orderBy: { updatedAt: "desc" },
  });

  // Which of these carry a valid, recently confirmed GRL certificate (stored copy only — no call to the lab).
  const certificates = await publicCertificatesForItems(items.map((item) => ({ id: item.id, businessId: business.id })));

  const viewer = await viewerMoney();

  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
      <header className="flex items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-ink-950">
          {business.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={business.logoUrl} alt="" className="h-9 w-9 object-contain" />
          ) : (
            <GemflowMark size={28} />
          )}
        </div>
        <div>
          <h1 className="text-xl font-semibold text-ink-900">{business.name}</h1>
          <p className="text-sm text-stone-500">Browse our collection</p>
        </div>
      </header>
      <ViewerCurrencySwitch current={viewer.currency} />
      </div>

      {items.length === 0 ? (
        <p className="rounded-lg bg-stone-50 px-4 py-6 text-center text-sm text-stone-500">
          Nothing featured online right now — check back soon.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <Link
              key={item.id}
              href={`/shop/${encodeURIComponent(item.sku)}`}
              className="card block overflow-hidden transition hover:shadow-card-hover"
            >
              <div className="-m-5 mb-3 aspect-square bg-stone-100">
                {item.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.images[0]} alt={item.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-stone-300">
                    <GemflowMark size={48} />
                  </div>
                )}
              </div>
              <p className="text-xs font-medium uppercase tracking-wide text-stone-400">{titleCase(item.category)}</p>
              <p className="mt-0.5 font-medium text-ink-900">{item.name}</p>
              {(item.gemstoneType || item.caratWeight) && (
                <p className="text-sm text-stone-600">
                  {[item.gemstoneType, item.caratWeight ? `${item.caratWeight} ct` : null].filter(Boolean).join(" · ")}
                </p>
              )}
              {gemDetailLine(item) && <p className="text-sm text-stone-600 [overflow-wrap:anywhere]">{gemDetailLine(item)}</p>}
              <div className="mt-1 text-sm font-semibold text-brand-700">{item.publicShowPrice ? <PublicPrice price={askingPrice(item, business.currency)} viewer={viewer} /> : PRICE_ON_REQUEST}</div>
              {certificates.has(item.id) && (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-stone-700">
                  <SealCheck size={14} weight="fill" className="shrink-0 text-brand-600" aria-hidden="true" />
                  Certified by {[...new Set(certificates.get(item.id)!.map((c) => c.laboratoryName))].join(", ")}
                </p>
              )}
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
