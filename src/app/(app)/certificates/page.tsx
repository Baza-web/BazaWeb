import Link from "next/link";
import { SealCheck } from "@/components/icons";
import { requireSessionOrRedirect } from "@/lib/auth";
import { gemLabApiConfigured } from "@/lib/gemlabApi";
import { PAPERS_SHOWN, allPapers } from "@/lib/papers";
import { canViewCertification } from "@/lib/rbac";
import { isMarketApart } from "@/lib/storefront";
import { canOpen } from "@/lib/tools";

export const metadata = { title: "Certificates" };

const STANDING = { valid: null, amended: null, replaced: "Replaced by a newer one", revoked: "Withdrawn by the lab", missing: "The lab no longer lists it" };

/** Every certificate and lab report of the business in one place, each with its soft copy. */
export default async function CertificatesPage() {
  const session = await requireSessionOrRedirect();
  if (!canViewCertification(session.roles)) return <p className="card max-w-lg text-sm text-stone-600">Your role can&apos;t see the certificates. Ask the owner if you should be able to.</p>;
  const { certificates, reports } = await allPapers(session);
  const stock = canOpen(session.tools, "/inventory") && !(await isMarketApart());
  const pieces = stock ? "/inventory" : session.tools.includes("shop") ? "/my-shop" : null;
  const labsOn = gemLabApiConfigured();
  const rows = [
    ...certificates.map((c) => ({
      key: c.id,
      piece: c.piece,
      partner: true,
      title: `${c.lab}, No. ${c.number}`,
      note: STANDING[c.standing] ?? c.hiddenBecause,
      good: "Certified by a GemLog partner lab",
      copy: c.url && { href: c.url, label: "Open it at the lab" },
    })),
    ...reports.map((r) => ({
      key: r.id,
      piece: r.piece,
      partner: false,
      title: `${r.labName} report, No. ${r.reportNumber}`,
      note: r.refusedNote,
      good: r.checkedOn ? `Verified by ${r.labName}` : "Your own word, until we have looked it up",
      copy: r.hasCopy ? { href: `/api/stone-report/${r.id}`, label: "Open the soft copy" } : null,
    })),
  ].sort((a, b) => a.piece.name.localeCompare(b.piece.name));

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="page-title">Certificates</h1>
          <p className="mt-1 text-sm text-stone-600">The certificates and lab reports of your pieces, with their soft copies. Only your business sees this page.</p>
        </div>
        {canOpen(session.tools, "/certification") && stock && (
          <Link href="/certification" className="btn-secondary min-h-[44px]">
            Requests to labs
          </Link>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="card">
          <p className="font-semibold text-ink-900">No certificate yet</p>
          <p className="mt-1 text-sm leading-relaxed text-stone-600">
            Open one of your pieces and go to “Certificates and lab reports”. {labsOn ? "Scan the QR of a partner lab's certificate, or add" : "Add"} a report from GRS, GIA or another lab with a photo or PDF of it.
          </p>
          {pieces && (
            <Link href={pieces} className="btn-primary mt-4 min-h-[44px]">
              Go to my pieces
            </Link>
          )}
        </div>
      ) : (
        <ul className="card divide-y divide-stone-100 !p-0">
          {rows.map((r) => (
            <li key={r.key} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-4 text-sm">
              <div className="min-w-0 flex-1 basis-60">
                {pieces ? (
                  <Link href={`${pieces}/${r.piece.id}`} className="inline-flex min-h-[44px] items-center text-base font-medium text-brand-700 hover:underline [overflow-wrap:anywhere]">
                    {r.piece.name}
                  </Link>
                ) : (
                  <p className="text-base font-medium text-ink-900 [overflow-wrap:anywhere]">{r.piece.name}</p>
                )}
                <p className="text-ink-900 [overflow-wrap:anywhere]">{r.title}</p>
                {r.note ? (
                  <p className="text-red-700 [overflow-wrap:anywhere]">Buyers don&apos;t see it: {r.note}</p>
                ) : (
                  <p className="flex items-start gap-1.5 text-stone-600">
                    {r.partner && <SealCheck size={16} weight="fill" className="mt-0.5 shrink-0 text-brand-700" aria-hidden="true" />}
                    {r.good}
                  </p>
                )}
              </div>
              {r.copy && (
                <a href={r.copy.href} target="_blank" rel="noopener noreferrer" className="btn-secondary min-h-[44px]">
                  {r.copy.label}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {(certificates.length === PAPERS_SHOWN || reports.length === PAPERS_SHOWN) && <p className="text-sm text-stone-600">Showing the newest {PAPERS_SHOWN} of each kind. The others are on their pieces.</p>}
      {!labsOn && <p className="text-sm text-stone-600">Our first partner labs are getting ready. Once they are open, you scan the QR of their certificate on the piece, and it is here too.</p>}
    </div>
  );
}
