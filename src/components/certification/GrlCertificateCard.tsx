"use client";

import { useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowSquareOut,
  ArrowsClockwise,
  Certificate,
  CheckCircle,
  CircleNotch,
  Info,
  LinkBreak,
  MagnifyingGlass,
  PaperPlaneTilt,
  WarningCircle,
  X,
} from "@/components/icons";
import type { ItemCertificationView, CertificateView, RequestView } from "@/lib/gemlabViews";
import { ITEM_KINDS, ITEM_KIND_LABELS, labShortName, type ComparisonRow } from "@/lib/gemlabContract";
import { CertificateStandingBadge, RequestStatusBadge } from "./badges";
import {
  cancelGrlCertificationRequest,
  linkGrlCertificate,
  lookUpGrlCertificate,
  refreshGrlForItem,
  requestGrlCertification,
  unlinkGrlCertificate,
  fillItemFromCertificate,
  type ActionDone,
  type ActionFailure,
  type CertificatePreview,
} from "@/app/(app)/certification/actions";

/**
 * The "Lab certificates" card on an inventory item.
 *
 * Everything it shows on load comes from the ERP's own stored copy (the
 * `view` prop, built on the server) — the lab is only contacted when
 * someone presses a button here, so the card, and the rest of the item
 * page around it, renders the same whether the lab is up or down.
 *
 * Wording is for a shop assistant: "request", "access", "refresh" — never
 * "submission", "scope" or "sync".
 */

type Notice = { tone: "success" | "error" | "info"; text: string } | null;

const tall = "min-h-[44px]";

function NoticeBar({ notice, onDismiss }: { notice: NonNullable<Notice>; onDismiss?: () => void }) {
  const styles = {
    success: "border-green-200 bg-green-50 text-green-800",
    error: "border-red-200 bg-red-50 text-red-800",
    info: "border-amber-200 bg-amber-50 text-amber-900",
  }[notice.tone];
  const Icon = notice.tone === "success" ? CheckCircle : notice.tone === "error" ? WarningCircle : Info;
  return (
    <div
      role={notice.tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${styles}`}
    >
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">{notice.text}</p>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="-m-2 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg opacity-70 hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-6px] focus-visible:outline-current"
          aria-label="Dismiss message"
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function Spinner() {
  return <CircleNotch size={16} className="animate-spin" aria-hidden="true" />;
}

const STANDING_WARNINGS: Partial<Record<CertificateView["standing"], (c: CertificateView) => string>> = {
  revoked: () =>
    "The lab has revoked this certificate. Don't sell or describe this item as certified on the strength of it — it has been taken off your public pages and new invoices.",
  replaced: (c) =>
    c.supersededBy
      ? `The lab has replaced this certificate with ${c.supersededBy}. Use the new one — this one is no longer shown on your public pages.`
      : "The lab has replaced this certificate with a newer one. This one is no longer shown on your public pages.",
  missing: () =>
    "The lab no longer lists this certificate. It has been taken off your public pages — check with the lab before relying on it.",
};

function CertificateBlock({
  certificate,
  canChange,
  busy,
  onUnlink,
  onFill,
}: {
  certificate: CertificateView;
  canChange: boolean;
  busy: boolean;
  onUnlink: (certificate: CertificateView) => void;
  onFill: (certificate: CertificateView) => void;
}) {
  const warning = STANDING_WARNINGS[certificate.standing]?.(certificate);
  return (
    <li className="rounded-xl border border-stone-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="font-mono text-base font-semibold text-ink-900 [overflow-wrap:anywhere]">{certificate.certificateNumber}</p>
          <p className="mt-0.5 text-sm text-stone-600">
            {certificate.typeLabel} · {certificate.laboratoryName}
            {certificate.issuedOn && <> · issued {certificate.issuedOn}</>}
          </p>
        </div>
        <CertificateStandingBadge standing={certificate.standing} />
      </div>

      {warning && (
        <div className="mt-3">
          <NoticeBar notice={{ tone: certificate.standing === "replaced" ? "info" : "error", text: warning }} />
        </div>
      )}

      {certificate.facts.length > 0 && (
        <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          {certificate.facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt className="text-xs text-stone-500">{fact.label}</dt>
              <dd className="text-sm font-medium text-ink-900 [overflow-wrap:anywhere]">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {canChange && certificate.canFill.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-stone-50 p-3 print:hidden">
          <p className="min-w-0 text-sm text-stone-700">Empty on this item, but on the certificate: {certificate.canFill.join(", ")}.</p>
          <button type="button" className={`btn-secondary ${tall}`} disabled={busy} onClick={() => onFill(certificate)}>
            Copy to this item
          </button>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-stone-100 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          {certificate.verificationUrl ? (
            <a
              href={certificate.verificationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`btn-secondary ${tall} print:hidden`}
            >
              <ArrowSquareOut size={16} aria-hidden="true" />
              Verify online
              <span className="sr-only"> (opens the lab&apos;s website in a new tab)</span>
            </a>
          ) : (
            <span className="text-xs text-stone-500 print:hidden">No online verification link for this certificate.</span>
          )}
          {canChange && (
            <button
              type="button"
              className={`btn-danger ${tall} print:hidden`}
              disabled={busy}
              onClick={() => onUnlink(certificate)}
              aria-label={`Unlink certificate ${certificate.certificateNumber}`}
            >
              <LinkBreak size={16} aria-hidden="true" />
              Unlink
            </button>
          )}
        </div>
        <p className="text-xs text-stone-500">
          Last checked with the lab {certificate.lastChecked}
          <span className="print:hidden"> · {certificate.linkedHow}</span>
        </p>
      </div>
    </li>
  );
}

const STEPS = ["Requested", "Received by lab", "Certified"] as const;

function requestHeadline(request: RequestView): string {
  switch (request.status) {
    case "REQUESTED":
      return "Requested — deliver the stone to the lab";
    case "RECEIVED":
      return `Received by lab${request.sampleNumber ? ` · sample ${request.sampleNumber}` : ""}`;
    case "CERTIFIED":
      return "Certified";
    case "REJECTED":
      return `Rejected: ${request.rejectionReason || "no reason given"}`;
    default:
      return "Cancelled";
  }
}

function RequestBlock({
  request,
  canChange,
  busy,
  onCancel,
}: {
  request: RequestView;
  canChange: boolean;
  busy: boolean;
  onCancel: (request: RequestView) => void;
}) {
  const stepIndex = request.status === "REQUESTED" ? 0 : request.status === "RECEIVED" ? 1 : request.status === "CERTIFIED" ? 2 : -1;
  return (
    <li className="rounded-xl border border-stone-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink-900 [overflow-wrap:anywhere]">{requestHeadline(request)}</p>
          <p className="mt-0.5 text-sm text-stone-600">
            {request.typeLabel} · {labShortName(request.laboratoryName)} · requested {request.requestedOn} by {request.requestedBy}
          </p>
        </div>
        <RequestStatusBadge status={request.status} />
      </div>

      {stepIndex >= 0 && (
        <ol className="mt-3 flex flex-wrap gap-x-2 gap-y-1 text-xs" aria-label={`Step ${stepIndex + 1} of ${STEPS.length}`}>
          {STEPS.map((step, i) => (
            <li
              key={step}
              aria-current={i === stepIndex ? "step" : undefined}
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 ${
                i < stepIndex
                  ? "bg-green-50 text-green-800"
                  : i === stepIndex
                    ? "bg-brand-100 font-semibold text-brand-800"
                    : "bg-stone-100 text-stone-500"
              }`}
            >
              {i < stepIndex ? (
                <CheckCircle size={14} weight="bold" aria-hidden="true" />
              ) : (
                <span aria-hidden="true">{i + 1}.</span>
              )}
              {step}
              {i < stepIndex && <span className="sr-only"> (done)</span>}
              {i === stepIndex && <span className="sr-only"> (current step)</span>}
            </li>
          ))}
        </ol>
      )}

      <p className="mt-3 text-sm text-stone-700 [overflow-wrap:anywhere]">{request.description}</p>
      {request.notes && <p className="mt-1 text-sm text-stone-500 [overflow-wrap:anywhere]">Notes: {request.notes}</p>}
      {request.status === "CERTIFIED" && request.certificateNumbers.length > 0 && (
        <p className="mt-1 text-sm text-stone-700">
          Certificate{request.certificateNumbers.length > 1 ? "s" : ""}:{" "}
          <span className="font-mono [overflow-wrap:anywhere]">{request.certificateNumbers.join(", ")}</span>
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-stone-100 pt-3">
        {canChange && request.status === "REQUESTED" ? (
          <button type="button" className={`btn-danger ${tall} print:hidden`} disabled={busy} onClick={() => onCancel(request)}>
            <X size={16} aria-hidden="true" />
            Cancel request
          </button>
        ) : (
          <span />
        )}
        <p className="text-xs text-stone-500">Last checked with the lab {request.lastChecked}</p>
      </div>
    </li>
  );
}

const VERDICT: Record<ComparisonRow["verdict"], { text: string; className: string; Icon: typeof CheckCircle }> = {
  match: { text: "Matches", className: "text-green-800", Icon: CheckCircle },
  differs: { text: "Looks different", className: "text-amber-800", Icon: WarningCircle },
  unknown: { text: "Can't compare", className: "text-stone-500", Icon: Info },
};

function PreviewPanel({
  preview,
  busy,
  onLink,
  onClose,
}: {
  preview: CertificatePreview;
  busy: boolean;
  onLink: () => void;
  onClose: () => void;
}) {
  return (
    <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/40 p-4" aria-live="polite">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">The lab says</p>
          <p className="font-mono text-base font-semibold text-ink-900 [overflow-wrap:anywhere]">{preview.certificateNumber}</p>
          <p className="mt-0.5 text-sm text-stone-600">
            {preview.typeLabel} · {preview.laboratoryName}
            {preview.issuedOn && <> · issued {preview.issuedOn}</>}
          </p>
        </div>
        <CertificateStandingBadge
          standing={
            preview.status === "ISSUED" ? "valid" : preview.status === "AMENDED" ? "amended" : preview.status === "SUPERSEDED" ? "replaced" : "revoked"
          }
        />
      </div>

      <p className="mt-3 text-sm font-medium text-ink-900">Is this the same stone?</p>
      <div className="mt-2 overflow-hidden rounded-lg border border-stone-200 bg-white">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">This item&apos;s details compared with the lab&apos;s certificate</caption>
          <thead className="hidden bg-stone-50 text-xs uppercase tracking-wide text-stone-500 sm:table-header-group">
            <tr>
              <th scope="col" className="px-3 py-2 font-semibold">Detail</th>
              <th scope="col" className="px-3 py-2 font-semibold">This item</th>
              <th scope="col" className="px-3 py-2 font-semibold">Certificate</th>
              <th scope="col" className="px-3 py-2 font-semibold">Check</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {preview.comparison.map((row) => {
              const verdict = VERDICT[row.verdict];
              return (
                <tr key={row.label} className="block px-3 py-2 sm:table-row sm:p-0">
                  <th scope="row" className="block text-xs font-semibold text-stone-500 sm:table-cell sm:px-3 sm:py-2 sm:text-sm sm:font-medium sm:text-ink-900">
                    {row.label}
                  </th>
                  <td className="block [overflow-wrap:anywhere] sm:table-cell sm:px-3 sm:py-2">
                    <span className="text-xs text-stone-500 sm:hidden">This item: </span>
                    {row.itemValue ?? <span className="text-stone-400">Not recorded</span>}
                  </td>
                  <td className="block [overflow-wrap:anywhere] sm:table-cell sm:px-3 sm:py-2">
                    <span className="text-xs text-stone-500 sm:hidden">Certificate: </span>
                    {row.labValue ?? <span className="text-stone-400">Not stated</span>}
                  </td>
                  <td className={`block sm:table-cell sm:px-3 sm:py-2 ${verdict.className}`}>
                    <span className="inline-flex items-center gap-1 text-xs font-medium">
                      <verdict.Icon size={14} weight="bold" aria-hidden="true" />
                      {verdict.text}
                      {row.note && <> — {row.note}</>}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {preview.differences > 0 && !preview.blocked && (
        <div className="mt-3">
          <NoticeBar
            notice={{
              tone: "info",
              text: `${preview.differences} detail${preview.differences === 1 ? "" : "s"} on this item ${
                preview.differences === 1 ? "doesn't" : "don't"
              } match the certificate. Check you have the right stone in front of you — you can still link it if you're sure.`,
            }}
          />
        </div>
      )}
      {preview.blocked && (
        <div className="mt-3">
          <NoticeBar notice={{ tone: "error", text: preview.blocked }} />
        </div>
      )}
      {!preview.hasVerifyLink && !preview.blocked && (
        <p className="mt-2 text-xs text-stone-500">
          The lab didn&apos;t give a usable online verification link for this certificate, so it won&apos;t be shown on your public
          pages.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {!preview.blocked && (
          <button type="button" className={`btn-primary ${tall}`} onClick={onLink} disabled={busy}>
            {busy ? <Spinner /> : <CheckCircle size={16} aria-hidden="true" />}
            {busy ? "Linking…" : preview.differences > 0 ? "Link it anyway" : "Link this certificate"}
          </button>
        )}
        <button type="button" className={`btn-secondary ${tall}`} onClick={onClose} disabled={busy}>
          {preview.blocked ? "Close" : "Not this one"}
        </button>
      </div>
    </div>
  );
}

export function GrlCertificateCard({ view }: { view: ItemCertificationView }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [working, setWorking] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [number, setNumber] = useState("");
  const [preview, setPreview] = useState<CertificatePreview | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);
  const numberInputId = useId();
  const formId = useId();
  const numberInputRef = useRef<HTMLInputElement>(null);

  const { access, certificates, requests } = view;
  const hasStored = certificates.length > 0 || requests.length > 0;
  const connected = access.state === "ready";

  // Not connected and nothing stored: say nothing at all to ordinary staff,
  // and give the one person who can fix it (an Owner) a short pointer. A
  // paused connection is also explained to the people who'd otherwise
  // wonder where their buttons went.
  const paused = access.state === "needs_attention";
  const visible = hasStored || connected || view.viewerIsOwner || (paused && view.canChange);
  if (!visible) return null;

  const busy = pending || working !== null;

  function run(label: string, action: () => Promise<ActionDone | ActionFailure>, after?: (ok: boolean) => void) {
    setWorking(label);
    setNotice(null);
    startTransition(async () => {
      try {
        const result = await action();
        setNotice({ tone: result.ok ? "success" : "error", text: result.ok ? result.message : result.error });
        after?.(result.ok);
        router.refresh();
      } catch {
        setNotice({ tone: "error", text: "Something went wrong — nothing was changed. Try again." });
      } finally {
        setWorking(null);
      }
    });
  }

  function handleLookup(event: React.FormEvent) {
    event.preventDefault();
    if (!number.trim()) {
      setNotice({ tone: "error", text: "Type the certificate number first." });
      numberInputRef.current?.focus();
      return;
    }
    setWorking("lookup");
    setNotice(null);
    setPreview(null);
    startTransition(async () => {
      try {
        const result = await lookUpGrlCertificate(view.itemId, number);
        if (result.ok) setPreview(result.preview);
        else setNotice({ tone: "error", text: result.error });
      } catch {
        setNotice({ tone: "error", text: "Something went wrong looking that up. Try again." });
      } finally {
        setWorking(null);
      }
    });
  }

  function handleLink() {
    if (!preview) return;
    run("link", () => linkGrlCertificate(view.itemId, preview.certificateNumber), (ok) => {
      if (ok) {
        setPreview(null);
        setNumber("");
      }
    });
  }

  function handleUnlink(certificate: CertificateView) {
    if (
      !confirm(
        `Unlink certificate ${certificate.certificateNumber} from this item?\n\nIt will stop showing on this item, its invoices and your public pages. The certificate itself stays with the lab, and you can link it again later.`,
      )
    ) {
      return;
    }
    run("unlink", () => unlinkGrlCertificate(certificate.id));
  }

  function handleFill(certificate: CertificateView) {
    run("fill", () => fillItemFromCertificate(certificate.id));
  }

  function handleCancel(request: RequestView) {
    if (!confirm("Cancel this certification request?\n\nOnly do this if the stone is NOT going to the lab. You can send a new request later.")) return;
    run("cancel", () => cancelGrlCertificationRequest(request.id));
  }

  function handleRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    run("request", () => requestGrlCertification(view.itemId, formData), (ok) => {
      if (ok) setRequestOpen(false);
    });
  }

  const showActions = view.canChange && connected;
  const onlyLab = view.severalLabs || view.sendTo.length !== 1 ? null : view.sendTo[0];
  const sendLabel = `Send to ${onlyLab ? onlyLab.shortName : "a lab"} for certification`;
  const openRequests = requests.filter((r) => r.status === "REQUESTED" || r.status === "RECEIVED");
  const pastRequests = requests.filter((r) => r.status !== "REQUESTED" && r.status !== "RECEIVED");

  return (
    <section className="card" aria-labelledby={`${formId}-title`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id={`${formId}-title`} className="flex items-center gap-2 text-sm font-medium text-ink-900">
          <Certificate size={18} className="text-brand-600" aria-hidden="true" />
          Lab certificates
        </h2>
        {showActions && hasStored && access.canLookupCertificates && (
          <button
            type="button"
            className={`btn-secondary ${tall} print:hidden`}
            disabled={busy}
            onClick={() => run("refresh", () => refreshGrlForItem(view.itemId))}
          >
            {working === "refresh" ? <Spinner /> : <ArrowsClockwise size={16} aria-hidden="true" />}
            {working === "refresh" ? "Checking with the lab…" : "Refresh"}
          </button>
        )}
      </div>

      <div className="mt-3 space-y-3">
        {/* Connection state — only ever one of these. */}
        {access.state === "not_configured" && view.viewerIsOwner && (
          <p className="rounded-lg bg-stone-50 px-3 py-2.5 text-sm text-stone-600">
            Lab certification isn&apos;t switched on for this server yet.{" "}
            <Link href="/settings" className="font-medium text-brand-700 underline hover:no-underline">
              See Settings
            </Link>
            .
          </p>
        )}
        {access.state === "not_connected" && view.viewerIsOwner && (
          <p className="rounded-lg bg-stone-50 px-3 py-2.5 text-sm text-stone-600">
            <Link href="/settings" className="font-medium text-brand-700 underline hover:no-underline">
              Connect a lab in Settings
            </Link>{" "}
            to link lab certificates to your items and send stones to the lab from here.
          </p>
        )}
        {access.state === "not_connected" && !view.viewerIsOwner && hasStored && (
          <NoticeBar notice={{ tone: "info", text: "No lab is connected any more, so this is the last known status and can't be refreshed." }} />
        )}
        {access.state === "needs_attention" && (
          <NoticeBar
            notice={{
              tone: "error",
              text: view.viewerIsOwner
                ? "The lab no longer accepts this business's key, so certificates can't be checked. Paste a new key in Settings."
                : "Lab certification is paused — the lab no longer accepts this business's key. Ask the Owner to reconnect it in Settings.",
            }}
          />
        )}
        {connected &&
          view.pausedLabs.map((name) => (
            <NoticeBar
              key={name}
              notice={{
                tone: "error",
                text: `${name} no longer accepts this business's key, so its certificates can't be checked. ${
                  view.viewerIsOwner ? "Paste a new key in Settings." : "Ask the Owner to reconnect it in Settings."
                }`,
              }}
            />
          ))}
        {connected && hasStored && view.staleNotices.map((text) => <NoticeBar key={text} notice={{ tone: "info", text }} />)}
        {notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}

        {certificates.length > 0 && (
          <ul className="space-y-3" aria-label="Linked certificates">
            {certificates.map((certificate) => (
              <CertificateBlock
                key={certificate.id}
                certificate={certificate}
                canChange={view.canChange}
                busy={busy}
                onUnlink={handleUnlink}
                onFill={handleFill}
              />
            ))}
          </ul>
        )}

        {openRequests.length > 0 && (
          <ul className="space-y-3" aria-label="Certification requests in progress">
            {openRequests.map((request) => (
              <RequestBlock key={request.id} request={request} canChange={view.canChange && connected} busy={busy} onCancel={handleCancel} />
            ))}
          </ul>
        )}

        {certificates.length === 0 && openRequests.length === 0 && (connected || hasStored) && (
          <p className="text-sm text-stone-500">
            No lab certificate is linked to this item yet
            {showActions ? " — link one you already have, or send the stone to the lab below." : "."}
          </p>
        )}

        {pastRequests.length > 0 && (
          <details className="rounded-lg border border-stone-200 print:hidden">
            <summary className={`flex cursor-pointer items-center px-3 text-sm text-stone-700 ${tall}`}>
              Earlier requests ({pastRequests.length})
            </summary>
            <ul className="space-y-3 p-3 pt-0">
              {pastRequests.map((request) => (
                <RequestBlock key={request.id} request={request} canChange={false} busy={busy} onCancel={handleCancel} />
              ))}
            </ul>
          </details>
        )}

        {showActions && (
          <div className="space-y-4 border-t border-stone-100 pt-4 print:hidden">
            {/* Link an existing certificate */}
            <div>
              <h3 className="text-sm font-medium text-ink-900">Link a certificate you already have</h3>
              {access.canLookupCertificates ? (
                <>
                  <form onSubmit={handleLookup} className="mt-2 flex flex-wrap items-end gap-2">
                    <div className="min-w-0 flex-1 basis-56">
                      <label className="label" htmlFor={numberInputId}>
                        Certificate number
                      </label>
                      <input
                        id={numberInputId}
                        ref={numberInputRef}
                        className={`input font-mono ${tall}`}
                        value={number}
                        onChange={(e) => setNumber(e.target.value)}
                        placeholder="e.g. GRL-2026-000005"
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        maxLength={64}
                        aria-describedby={`${numberInputId}-help`}
                        disabled={busy}
                      />
                    </div>
                    <button type="submit" className={`btn-secondary ${tall}`} disabled={busy}>
                      {working === "lookup" ? <Spinner /> : <MagnifyingGlass size={16} aria-hidden="true" />}
                      {working === "lookup" ? "Looking it up…" : "Look up"}
                    </button>
                  </form>
                  <p id={`${numberInputId}-help`} className="mt-1 text-xs text-stone-500">
                    Exactly as printed on the certificate{view.severalLabs && ", from any of your labs"}. You&apos;ll see the lab&apos;s details before anything is linked.
                  </p>
                  {preview && <PreviewPanel preview={preview} busy={busy} onLink={handleLink} onClose={() => setPreview(null)} />}
                </>
              ) : (
                <p className="mt-2 rounded-lg bg-stone-50 px-3 py-2.5 text-sm text-stone-600">
                  This key can&apos;t look up certificates — ask the lab for a new key with certificate access.
                </p>
              )}
            </div>

            {/* Send to the lab */}
            <div>
              <h3 className="text-sm font-medium text-ink-900">{sendLabel}</h3>
              {!access.canSendRequests ? (
                <p className="mt-2 rounded-lg bg-stone-50 px-3 py-2.5 text-sm text-stone-600">
                  This key can&apos;t send certification requests — ask the lab for a new key with request access.
                </p>
              ) : view.hasOpenRequest ? (
                <p className="mt-2 text-sm text-stone-500">This item already has a request in progress (above).</p>
              ) : view.cannotRequestReason ? (
                <p className="mt-2 text-sm text-stone-500">{view.cannotRequestReason}</p>
              ) : !requestOpen ? (
                <>
                  <p className="mt-1 text-xs text-stone-500">
                    Tells the lab this stone is coming. You still need to deliver it to them.
                  </p>
                  <button type="button" className={`btn-primary mt-2 ${tall}`} onClick={() => setRequestOpen(true)} disabled={busy}>
                    <PaperPlaneTilt size={16} aria-hidden="true" />
                    {sendLabel}
                  </button>
                </>
              ) : (
                <form onSubmit={handleRequest} className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {view.sendTo.length > 1 ? (
                    <div className="sm:col-span-2">
                      <label className="label" htmlFor={`${formId}-lab`}>
                        Which lab? <span aria-hidden="true">*</span>
                      </label>
                      <select id={`${formId}-lab`} name="connectionId" className={`input ${tall}`} defaultValue="" required disabled={busy}>
                        <option value="" disabled>
                          Choose a lab
                        </option>
                        {view.sendTo.map((lab) => (
                          <option key={lab.connectionId} value={lab.connectionId}>
                            {lab.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <input type="hidden" name="connectionId" value={view.sendTo[0]?.connectionId ?? ""} />
                  )}
                  <div>
                    <label className="label" htmlFor={`${formId}-type`}>
                      Certificate type
                    </label>
                    <select id={`${formId}-type`} name="certificateType" className={`input ${tall}`} defaultValue={view.defaults.certificateType} disabled={busy}>
                      {view.certificateTypes.map((type) => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor={`${formId}-kind`}>
                      What are you sending?
                    </label>
                    <select id={`${formId}-kind`} name="itemKind" className={`input ${tall}`} defaultValue={view.defaults.itemKind} disabled={busy}>
                      {ITEM_KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {ITEM_KIND_LABELS[kind]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label" htmlFor={`${formId}-description`}>
                      Description for the lab <span aria-hidden="true">*</span>
                    </label>
                    <textarea
                      id={`${formId}-description`}
                      name="description"
                      className="input"
                      rows={2}
                      required
                      minLength={3}
                      maxLength={500}
                      defaultValue={view.defaults.description}
                      aria-describedby={`${formId}-description-help`}
                      disabled={busy}
                    />
                    <p id={`${formId}-description-help`} className="mt-1 text-xs text-stone-500">
                      Filled in from this item — the lab uses it to match the stone you hand over. Don&apos;t include prices or
                      customer details.
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label" htmlFor={`${formId}-notes`}>
                      Notes for the lab (optional)
                    </label>
                    <textarea
                      id={`${formId}-notes`}
                      name="notes"
                      className="input"
                      rows={2}
                      maxLength={1000}
                      placeholder="e.g. Needed by Friday"
                      disabled={busy}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2 sm:col-span-2">
                    <button type="submit" className={`btn-primary ${tall}`} disabled={busy}>
                      {working === "request" ? <Spinner /> : <PaperPlaneTilt size={16} aria-hidden="true" />}
                      {working === "request" ? "Sending…" : "Send request"}
                    </button>
                    <button type="button" className={`btn-secondary ${tall}`} onClick={() => setRequestOpen(false)} disabled={busy}>
                      Not now
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
