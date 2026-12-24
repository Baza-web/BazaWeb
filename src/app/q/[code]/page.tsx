import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { unscopedDb } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { resolveQRTarget, hashIp, type PublicTarget } from "@/lib/qr";
import { formatMoney } from "@/lib/utils";
import { GemflowMark } from "@/components/GemflowLogo";
import { gemDetailRows } from "@/lib/gemDetails";

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

type PublicBusiness = { name: string; logoUrl: string | null };

/**
 * Everything this page knows, from the scanned code alone. Unscoped on
 * purpose (see unscopedDb in src/lib/db.ts): there is no tenant context on
 * a public scan, and the answer must not depend on whether the visitor's
 * browser also happens to hold a staff cookie for some business. `code` is
 * globally unique, and every later lookup is filtered by the business that
 * owns it. Memoized per request so generateMetadata and the page share one
 * lookup — recording the scan is NOT in here, so it still happens once.
 */
const loadScan = cache(async (code: string) => {
  const qr = await unscopedDb.qRCode.findUnique({ where: { code } });
  if (!qr) return null;
  const business = await unscopedDb.business.findUnique({
    where: { id: qr.businessId },
    select: { name: true, logoUrl: true, active: true },
  });
  if (!business) return null;
  const live = qr.active && business.active;
  const target: PublicTarget = live
    ? await resolveQRTarget(qr.targetType, qr.targetId, qr.externalUrl, qr.businessId)
    : { kind: "not_found" };
  const publicBusiness: PublicBusiness = { name: business.name, logoUrl: business.logoUrl };
  return { qr, live, businessActive: business.active, target, business: publicBusiness };
});

function targetTitle(target: PublicTarget): string | null {
  switch (target.kind) {
    case "product":
      return target.name;
    case "gemstone":
      return target.gemstoneType;
    case "certificate":
      return `Gold Certificate #${target.certificateNumber}`;
    case "boutique":
      return target.name;
    case "tour":
      return target.title;
    default:
      return null;
  }
}

/**
 * Replaces the app-wide metadata (which names one business and links the
 * staff app's install manifest) with this code's own business and item, and
 * keeps these pages out of search engines — a sticker's page is for whoever
 * is holding the piece, not for indexing.
 */
export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const scan = await loadScan(code);
  const named = scan && scan.businessActive;
  const title = named ? [targetTitle(scan.target), scan.business.name].filter(Boolean).join(" · ") : "Item record";
  return {
    title,
    description: named ? `Item record from ${scan.business.name}` : "Item record",
    manifest: null,
    appleWebApp: null,
    robots: { index: false, follow: false },
  };
}

function Shell({ business, children }: { business: PublicBusiness | null; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-stone-50">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-md items-center gap-3 px-5 py-4">
          {business ? (
            <>
              {business.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={business.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-stone-200 bg-white object-contain p-0.5" />
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-ink-950">
                  <GemflowMark size={24} />
                </span>
              )}
              <p className="min-w-0 break-words font-display text-xl font-semibold leading-tight text-ink-900">{business.name}</p>
            </>
          ) : (
            <p className="text-sm font-medium text-stone-600">Item record</p>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-md px-5 pb-12 pt-6">{children}</main>
    </div>
  );
}

function NotActive({ business }: { business: PublicBusiness | null }) {
  return (
    <Shell business={business}>
      <div className="card">
        <h1 className="text-lg font-semibold text-ink-900">This code isn&apos;t active</h1>
        <p className="mt-2 text-base text-stone-600">
          It may have been retired. Please contact {business ? business.name : "the boutique"} for help.
        </p>
      </div>
    </Shell>
  );
}

/** Swipeable on a phone with no script at all: a scroll-snap row, one photo per screen-width. */
function Gallery({ images, alt }: { images: string[]; alt: string }) {
  if (images.length === 0) return null;
  const shown = images.slice(0, 8);
  const many = shown.length > 1;
  return (
    <div className="-mx-5 mb-5">
      <div
        className="flex snap-x snap-mandatory gap-2 overflow-x-auto px-5 pb-1"
        tabIndex={many ? 0 : undefined}
        role={many ? "group" : undefined}
        aria-label={many ? `${shown.length} photos` : undefined}
      >
        {shown.map((src, index) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src}
            src={src}
            alt={index === 0 ? alt : `${alt} — photo ${index + 1}`}
            loading={index === 0 ? "eager" : "lazy"}
            className={`aspect-square shrink-0 snap-center rounded-2xl border border-stone-200 bg-white object-cover ${many ? "w-[88%]" : "w-full"}`}
          />
        ))}
      </div>
      {many && <p className="mt-2 px-5 text-xs text-stone-500">{shown.length} photos — swipe to see more</p>}
    </div>
  );
}

function SpecList({ rows }: { rows: { label: string; value: React.ReactNode }[] }) {
  const present = rows.filter((r) => r.value !== null && r.value !== undefined && r.value !== "");
  if (present.length === 0) return null;
  return (
    <dl className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white">
      {present.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-4 px-4 py-3">
          <dt className="shrink-0 text-sm text-stone-600">{r.label}</dt>
          <dd className="min-w-0 break-words text-right text-base font-medium text-ink-900">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function titleCase(value: string) {
  return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ");
}

const TITLE_CLASS = "break-words font-display text-3xl font-semibold leading-tight text-ink-900";

/**
 * Public, unauthenticated — anyone with the printed QR code reaches this.
 * Every field shown comes from resolveQRTarget's own allow-list, never a
 * raw model lookup here, so there's no way for this page to accidentally
 * grow a confidential field later. Nothing in the HTML is an internal id:
 * the only identifiers are the item's SKU and the label code the visitor
 * already holds — except the "Open in inventory" link, which is rendered
 * only for a signed-in staff member of the very business that owns the code.
 */
export default async function QRScanPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const scan = await loadScan(code);

  if (!scan || !scan.businessActive) return <NotActive business={null} />;
  if (!scan.live) return <NotActive business={scan.business} />;

  // No tenant context here, so this write names its business explicitly
  // (the code's own) instead of relying on cookie-derived scoping.
  const [ip, h] = await Promise.all([clientIp(), headers()]);
  await unscopedDb.qRScan.create({
    data: {
      qrCodeId: scan.qr.id,
      ipHash: ip === "unknown" ? null : hashIp(ip),
      userAgent: h.get("user-agent")?.slice(0, 300) || null,
      referrer: h.get("referer")?.slice(0, 300) || null,
      businessId: scan.qr.businessId,
    },
  });

  const { target, business } = scan;

  if (target.kind === "redirect") redirect(target.url);
  // A deleted item / order / branch behind a still-printed code is an
  // ordinary event, not an error page.
  if (target.kind === "not_found") return <NotActive business={business} />;

  if (target.kind === "product") {
    // Only on the ERP host does a staff cookie exist at all; on the public
    // verify host this is always null and nothing staff-related renders.
    const session = await getSession();
    const staffItemHref =
      session && session.businessId === scan.qr.businessId && scan.qr.targetId ? `/inventory/${scan.qr.targetId}` : null;

    return (
      <Shell business={business}>
        <Gallery images={target.images} alt={target.name} />
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">{titleCase(target.category)}</p>
        <h1 className={`mt-1 ${TITLE_CLASS}`}>{target.name}</h1>
        <p className="mt-1 text-sm text-stone-600">
          SKU <span className="font-medium text-ink-900">{target.sku}</span>
        </p>
        {target.price !== null && <p className="mt-3 text-2xl font-semibold text-ink-900">{formatMoney(target.price.amount, target.price.currency)}</p>}

        <div className="mt-5">
          <SpecList
            rows={[
              { label: "Gemstone", value: target.gemstoneType },
              { label: "Carat weight", value: target.caratWeight ? `${target.caratWeight} ct` : null },
              { label: "Shape / cut", value: target.cut },
              { label: "Clarity", value: target.clarity },
              ...gemDetailRows(target.details),
              { label: "Metal", value: [target.metalType, target.metalPurity].filter(Boolean).join(" · ") },
              { label: "Certification", value: target.certification },
            ]}
          />
        </div>

        <p className="mt-6 text-sm leading-relaxed text-stone-600">
          This is {business.name}&apos;s own record for the piece carrying this label. Label code{" "}
          <span className="font-mono font-medium tracking-wider text-ink-900">{scan.qr.code}</span>.
        </p>

        {staffItemHref && (
          <Link href={staffItemHref} className="btn-secondary mt-6 w-full py-3">
            Open in inventory
          </Link>
        )}
      </Shell>
    );
  }

  if (target.kind === "gemstone") {
    return (
      <Shell business={business}>
        <Gallery images={target.photos} alt={target.gemstoneType} />
        <h1 className={TITLE_CLASS}>{target.gemstoneType}</h1>
        {target.verified && <span className="badge mt-2 bg-emerald-100 text-emerald-800">✓ Verified authentic</span>}
        <div className="mt-5">
          <SpecList
            rows={[
              { label: "Carat weight", value: target.caratWeight ? `${target.caratWeight} ct` : null },
              { label: "Cut", value: target.cut },
              { label: "Colour", value: target.color },
              { label: "Clarity", value: target.clarity },
              { label: "Origin", value: target.origin },
              { label: "Treatment", value: target.treatment },
              { label: "Certificate #", value: target.certificateNumber },
            ]}
          />
        </div>
      </Shell>
    );
  }

  if (target.kind === "certificate") {
    const statusStyle =
      target.verificationStatus === "VERIFIED"
        ? "bg-emerald-100 text-emerald-800"
        : target.verificationStatus === "REJECTED"
          ? "bg-red-100 text-red-800"
          : "bg-amber-100 text-amber-800";
    return (
      <Shell business={business}>
        <h1 className={TITLE_CLASS}>Gold Certificate #{target.certificateNumber}</h1>
        <span className={`badge mt-2 ${statusStyle}`}>{target.verificationStatus}</span>
        <div className="mt-5">
          <SpecList
            rows={[
              { label: "Issuing authority", value: target.issuingAuthority },
              { label: "Specification", value: target.goldSpecification },
            ]}
          />
        </div>
      </Shell>
    );
  }

  if (target.kind === "boutique") {
    const mapUrl = target.latitude && target.longitude ? `https://maps.google.com/?q=${target.latitude},${target.longitude}` : null;
    return (
      <Shell business={business}>
        <h1 className={TITLE_CLASS}>{target.name}</h1>
        <div className="mt-5">
          <SpecList
            rows={[
              { label: "Address", value: target.address },
              { label: "Phone", value: target.phone },
            ]}
          />
        </div>
        {mapUrl && (
          <a href={mapUrl} className="btn-secondary mt-6 w-full py-3">
            Open in Maps
          </a>
        )}
      </Shell>
    );
  }

  // target.kind === "tour"
  return (
    <Shell business={business}>
      <Gallery images={target.images} alt={target.title} />
      <h1 className={TITLE_CLASS}>{target.title}</h1>
      {target.destination && <p className="mt-1 text-sm text-stone-600">{target.destination}</p>}
      {target.description && <p className="mt-4 text-base leading-relaxed text-ink-800">{target.description}</p>}
      <div className="mt-5">
        <SpecList
          rows={[
            { label: "Duration", value: target.durationMinutes ? `${target.durationMinutes} min` : null },
            { label: "Price", value: target.priceAdult ? `${target.currency} ${target.priceAdult}` : null },
          ]}
        />
      </div>
    </Shell>
  );
}
