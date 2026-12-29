import { ArrowSquareOut, CheckCircle, SealCheck } from "@/components/icons";
import type { PublicCertificate } from "@/lib/gemlabPublic";
import { reportTitle, reportWords, type OutsideReport } from "@/lib/stoneReportRules";

/** How we call a lab that issues its certificates on GemLab OS. The owner's words, 26 December 2026; the lab's own name always stands beside them. */
export const PARTNER_LAB = "Certified by a GemLog partner lab";

/**
 * How such a certificate appears on the public, logged-out pages (a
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
        <li key={certificate.certificateNumber} className="rounded-2xl bg-paper-pale p-4">
          <p className="flex items-center gap-2 font-bold text-paper-ink">
            <SealCheck size={18} weight="fill" className="shrink-0 text-paper-blue" aria-hidden="true" />
            {PARTNER_LAB}
          </p>
          <p className="mt-1 font-semibold text-paper-ink [overflow-wrap:anywhere]">{certificate.laboratoryName}</p>
          <p className="text-[15px] text-paper-muted">
            {certificate.typeLabel} · Certificate{" "}
            <span className="font-medium [overflow-wrap:anywhere]">{certificate.certificateNumber}</span>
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
          <p className="text-[14px] leading-snug text-paper-muted">The lab confirms this certificate. Compare its weight and colour with the stone, and ask to get it with the piece.</p>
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
    <div className="mt-3 text-[15px]">
      <p className="flex items-start gap-1">
        <SealCheck size={14} weight="fill" className="mt-px shrink-0 text-paper-blue" aria-hidden="true" />
        <span className="[overflow-wrap:anywhere]">
          {PARTNER_LAB}: {certificate.laboratoryName}
        </span>
      </p>
      <a
        href={certificate.verificationUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-[44px] flex-wrap items-center gap-x-1 font-medium text-paper-blue underline underline-offset-2 hover:no-underline"
      >
        Verify <span className="[overflow-wrap:anywhere]">{certificate.certificateNumber}</span>
        <ArrowSquareOut size={12} aria-hidden="true" />
        <span className="sr-only"> with the lab (opens in a new tab)</span>
      </a>
    </div>
  );
}

/** Reports of labs that are not on GemLab OS: whose word it is, always said first. */
export function OutsideReportList({ reports }: { reports: OutsideReport[] }) {
  if (reports.length === 0) return null;
  return (
    <ul className="mt-4 space-y-2" aria-label="Reports from other labs">
      {reports.map((r) => (
        <li key={r.labName + r.reportNumber} className="rounded-2xl border border-paper-line p-4">
          <p className="flex items-center gap-2 font-bold text-paper-ink [overflow-wrap:anywhere]">
            {r.checkedAt && <CheckCircle size={18} weight="fill" className="shrink-0 text-paper-blue" aria-hidden="true" />}
            {reportTitle(r)}
          </p>
          <p className="mt-1 text-[15px] text-paper-muted">
            Report number <span className="font-medium text-paper-ink [overflow-wrap:anywhere]">{r.reportNumber}</span>
          </p>
          <p className="mt-1 text-[14px] leading-snug text-paper-muted">{reportWords(r)}</p>
          {r.copyUrl && (
            <a href={r.copyUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 text-[15px] font-semibold text-paper-blue underline underline-offset-4 hover:no-underline">
              <ArrowSquareOut size={16} aria-hidden="true" />
              Open the seller&apos;s copy
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
