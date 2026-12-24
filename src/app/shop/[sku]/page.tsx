import Link from "next/link";
import { notFound } from "next/navigation";
import { unscopedDb } from "@/lib/db";
import { askingPrice } from "@/lib/currency";
import { viewerMoney } from "@/lib/viewerCurrency";
import { PublicPrice } from "@/components/PublicPrice";
import { ViewerCurrencySwitch } from "@/components/ViewerCurrencySwitch";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { resolveStorefrontBusiness, buildWhatsAppLink } from "@/lib/storefront";
import { GemflowMark } from "@/components/GemflowLogo";
import { ArrowLeft, WhatsappLogo } from "@/components/icons";
import { publicCertificatesForItems } from "@/lib/gemlabPublic";
import { PublicCertificateList } from "@/components/certification/PublicCertificate";
import { SELLER_STATED, gemDetailRows } from "@/lib/gemDetails";

function titleCase(value: string) {
  return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ");
}

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <p className="py-1 text-sm">
      <span className="text-stone-500">{label}: </span>
      <span className="font-medium text-ink-900">{value}</span>
    </p>
  );
}

export default async function StorefrontItemPage({ params }: { params: Promise<{ sku: string }> }) {
  const { sku } = await params;
  const business = await resolveStorefrontBusiness();
  if (!business) notFound();

  // Unscoped (public route) but explicitly filtered to this resolved business
  // AND visibility PUBLIC — never trust the sku alone to decide what's public.
  const item = await unscopedDb.inventoryItem.findFirst({
    where: { sku, businessId: business.id, visibility: "PUBLIC", status: "IN_STOCK", quantity: { gt: 0 } },
  });
  if (!item) notFound();

  // GRL certificates: valid ones only, from the ERP's stored copy — this public page never calls the lab,
  // and a revoked / replaced / unconfirmed certificate is simply not returned (see gemlabPublic.ts).
  const certificates =
    (await publicCertificatesForItems([{ id: item.id, businessId: business.id }])).get(item.id) ?? [];

  const viewer = await viewerMoney();
  const whatsappLink = buildWhatsAppLink(business.whatsappContactNumber, item.name, item.sku);

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <Link href="/shop" className="flex min-h-[44px] items-center gap-1.5 text-sm text-stone-500 hover:text-ink-900">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to {business.name}
      </Link>
      {item.publicShowPrice && <ViewerCurrencySwitch current={viewer.currency} />}
      </div>

      <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
        <div>
          {item.images[0] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.images[0]} alt={item.name} className="aspect-square w-full rounded-xl object-cover" />
          ) : (
            <div className="flex aspect-square w-full items-center justify-center rounded-xl bg-stone-100 text-stone-300">
              <GemflowMark size={64} />
            </div>
          )}
          {item.images.length > 1 && (
            <div className="mt-2 grid grid-cols-4 gap-2">
              {item.images.slice(1, 5).map((src) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={src} src={src} alt="" className="aspect-square rounded-lg object-cover" />
              ))}
            </div>
          )}
        </div>

        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-stone-400">{titleCase(item.category)}</p>
          <h1 className="mt-1 text-2xl font-semibold text-ink-900">{item.name}</h1>
          <div className="mt-2 text-xl font-semibold text-brand-700">{item.publicShowPrice ? <PublicPrice price={askingPrice(item, business.currency)} viewer={viewer} /> : PRICE_ON_REQUEST}</div>

          {item.onlineDescription && <p className="mt-4 text-sm leading-relaxed text-stone-700">{item.onlineDescription}</p>}

          <div className="mt-4 divide-y divide-stone-100 border-y border-stone-100">
            <Spec label="Metal" value={[item.metalType, item.metalPurity].filter(Boolean).join(" ")} />
            <Spec label="Weight" value={item.grossWeightG ? `${item.grossWeightG}g` : null} />
            <Spec label="Gemstone" value={item.gemstoneType} />
            <Spec label="Carat weight" value={item.caratWeight} />
            <Spec label="Clarity" value={item.clarity} />
            <Spec label="Shape / cut" value={item.cut} />
            {gemDetailRows(item).map((r) => (
              <Spec key={r.label} label={r.label} value={r.value} />
            ))}
            <Spec label="Certification" value={item.certification} />
          </div>

          {gemDetailRows(item).some((r) => r.value) && <p className="mt-2 text-sm text-stone-600">{SELLER_STATED}</p>}

          <PublicCertificateList certificates={certificates} />

          {whatsappLink && (
            <a
              href={whatsappLink}
              target="_blank"
              rel="noreferrer"
              className="btn-primary mt-6 inline-flex items-center gap-2"
            >
              <WhatsappLogo size={18} aria-hidden="true" />
              Enquire on WhatsApp
            </a>
          )}
        </div>
      </div>
    </main>
  );
}
