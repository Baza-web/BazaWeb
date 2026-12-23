import { ArrowSquareOut, SealCheck } from "@/components/icons";
import type { PublicCertificate } from "@/lib/gemlabPublic";

/**
 * How a GRL certificate appears on the public, logged-out pages (a
 * business's /shop and the marketplace): certificate number, lab name,
 * certificate type and a link to the lab's own verification page — and
 * nothing else. What gets here has already been through
 * publicCertificatesForItems() (valid, recently confirmed, safe link); this
 * component only draws it.
 *
 * Every string from the lab is rendered as text. The link opens the lab's
 * site in a new tab with rel="noopener noreferrer", so the lab's page gets
 * no handle on this one and no referrer.
 */
export function PublicCertificateList({ certificates }: { certificates: PublicCertificate[] }) {
  if (certificates.length === 0) return null;
  return (
    <ul className="mt-4 space-y-2" aria-label="Laboratory certificates">
      {certificates.map((certificate) => (
        <li key={certificate.certificateNumber} className="rounded-xl border border-brand-200 bg-brand-50/50 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink-900">
            <SealCheck size={18} weight="fill" className="shrink-0 text-brand-600" aria-hidden="true" />
            Certified by {certificate.laboratoryName}
          </p>
          <p className="mt-1 text-sm text-stone-700">
            {certificate.typeLabel} · Certificate{" "}
            <span className="font-mono font-medium [overflow-wrap:anywhere]">{certificate.certificateNumber}</span>
          </p>
          <a
            href={certificate.verificationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-brand-700 underline decoration-brand-300 underline-offset-4 hover:decoration-brand-600"
          >
            <ArrowSquareOut size={16} aria-hidden="true" />
            Verify this certificate with the lab
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * The one-line version for a grid card (the marketplace, a shop's listing).
 * It contains a link, so the caller places it OUTSIDE the card's own link —
 * a link inside a link is invalid and unpredictable to click.
 */
export function PublicCertificateLine({
  certificate,
  tone = "light",
}: {
  certificate: PublicCertificate;
  tone?: "light" | "dark";
}) {
  const dark = tone === "dark";
  return (
    <p className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs ${dark ? "text-ink-200" : "text-stone-600"}`}>
      <SealCheck size={14} weight="fill" className={`shrink-0 ${dark ? "text-brand-300" : "text-brand-600"}`} aria-hidden="true" />
      <span>
        {certificate.laboratoryName} · {certificate.typeLabel} ·{" "}
        <span className="font-mono [overflow-wrap:anywhere]">{certificate.certificateNumber}</span>
      </span>
      <a
        href={certificate.verificationUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex min-h-[44px] items-center gap-1 font-medium underline underline-offset-2 hover:no-underline ${
          dark ? "text-brand-300" : "text-brand-700"
        }`}
      >
        Verify
        <ArrowSquareOut size={12} aria-hidden="true" />
        <span className="sr-only">
          {" "}
          certificate {certificate.certificateNumber} with the lab (opens in a new tab)
        </span>
      </a>
    </p>
  );
}
