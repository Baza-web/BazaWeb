import { CheckCircle, Clock, PaperPlaneTilt, SealCheck, WarningCircle, XCircle } from "@/components/icons";
import type { CertificateStanding } from "@/lib/gemlabViews";
import type { SubmissionStatus } from "@/lib/gemlabContract";

/**
 * Status badges for lab certificates and certification requests. Every one
 * pairs a colour with an icon AND words, so the status never depends on
 * colour alone (and reads the same on a black-and-white print).
 *
 * No hooks and no "use client": used from server pages (inventory list,
 * Certification page) and from the client card alike.
 */

const STANDING: Record<CertificateStanding, { label: string; className: string; Icon: typeof CheckCircle }> = {
  valid: { label: "Valid", className: "bg-green-100 text-green-800", Icon: CheckCircle },
  amended: { label: "Valid (amended)", className: "bg-green-100 text-green-800", Icon: CheckCircle },
  replaced: { label: "Replaced", className: "bg-amber-100 text-amber-800", Icon: WarningCircle },
  revoked: { label: "Revoked", className: "bg-red-100 text-red-800", Icon: XCircle },
  missing: { label: "No longer listed", className: "bg-red-100 text-red-800", Icon: XCircle },
};

export function CertificateStandingBadge({ standing }: { standing: CertificateStanding }) {
  const { label, className, Icon } = STANDING[standing];
  return (
    <span className={`badge whitespace-nowrap ${className}`}>
      <Icon size={14} weight="bold" aria-hidden="true" />
      {label}
    </span>
  );
}

const REQUEST: Record<SubmissionStatus, { label: string; className: string; Icon: typeof CheckCircle }> = {
  REQUESTED: { label: "Requested", className: "bg-blue-100 text-blue-800", Icon: PaperPlaneTilt },
  RECEIVED: { label: "At the lab", className: "bg-purple-100 text-purple-800", Icon: Clock },
  CERTIFIED: { label: "Certified", className: "bg-green-100 text-green-800", Icon: CheckCircle },
  REJECTED: { label: "Rejected", className: "bg-red-100 text-red-800", Icon: XCircle },
  CANCELLED: { label: "Cancelled", className: "bg-stone-200 text-stone-700", Icon: XCircle },
};

export function RequestStatusBadge({ status }: { status: SubmissionStatus }) {
  const { label, className, Icon } = REQUEST[status];
  return (
    <span className={`badge whitespace-nowrap ${className}`}>
      <Icon size={14} weight="bold" aria-hidden="true" />
      {label}
    </span>
  );
}

/** The compact indicator on the inventory list. */
export function ItemCertificationBadge({ kind }: { kind: "certified" | "requested" | "attention" }) {
  if (kind === "certified") {
    return (
      <span className="badge whitespace-nowrap bg-green-100 text-green-800">
        <SealCheck size={14} weight="bold" aria-hidden="true" />
        Lab certified
      </span>
    );
  }
  if (kind === "requested") {
    return (
      <span className="badge whitespace-nowrap bg-blue-100 text-blue-800">
        <PaperPlaneTilt size={14} weight="bold" aria-hidden="true" />
        Sent to a lab
      </span>
    );
  }
  return (
    <span className="badge whitespace-nowrap bg-red-100 text-red-800">
      <WarningCircle size={14} weight="bold" aria-hidden="true" />
      Certificate needs attention
    </span>
  );
}
