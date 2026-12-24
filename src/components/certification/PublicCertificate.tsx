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
        <li key={certificate.certificateNumber} className="border border-paper-blue bg-paper-pale p-4">
          <p className="flex items-center gap-2 font-bold text-paper-ink">
            <SealCheck size={18} weight="fill" className="shrink-0 text-paper-blue" aria-hidden="true" />
            Certified by {certificate.laboratoryName}
          </p>
          <p className="mt-1 text-[15px] text-paper-muted">
            {certificate.typeLabel} · Certificate{" "}
            <span className="font-label font-medium [overflow-wrap:anywhere]">{certificate.certificateNumber}</span>
          </p>
          <a
            href={certificate.verificationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 text-[15px] font-semibold text-paper-blue underline underline-offset-4 hover:no-underline"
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
 * The short version for a grid card (the marketplace, a shop's listing).
 * It is a link, so the caller places it OUTSIDE the card's own link —
 * a link inside a link is invalid and unpredictable to click.
 */
export function PublicCertificateLine({ certificate }: { certificate: PublicCertificate }) {
  return (
    <div className="border-t border-paper-ink px-3 pt-2 text-[14px] sm:px-3.5">
      <p className="flex items-start gap-1">
        <SealCheck size={14} weight="fill" className="mt-px shrink-0 text-paper-blue" aria-hidden="true" />
        <span className="[overflow-wrap:anywhere]">Certified by {certificate.laboratoryName}</span>
      </p>
      <a
        href={certificate.verificationUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-[44px] flex-wrap items-center gap-x-1 font-medium text-paper-blue underline underline-offset-2 hover:no-underline"
      >
        Verify <span className="font-label [overflow-wrap:anywhere]">{certificate.certificateNumber}</span>
        <ArrowSquareOut size={12} aria-hidden="true" />
        <span className="sr-only"> with the lab (opens in a new tab)</span>
      </a>
    </div>
  );
}
