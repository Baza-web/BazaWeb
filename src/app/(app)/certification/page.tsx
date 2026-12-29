import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageIntegrations, canRefreshAllCertification, canViewCertification } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import { combineGemLabAccess, connectedLabs, gemLabStaffAppUrl, toConnectedLabs } from "@/lib/gemlab";
import {
  ATTENTION_LINK_WHERE,
  OPEN_REQUEST_WHERE,
  VALID_LINK_WHERE,
  requestStatusText,
  staleNoticesFor,
  toCertificateView,
  toRequestView,
} from "@/lib/gemlabViews";
import { labShortName } from "@/lib/gemlabContract";
import { PUBLIC_MAX_AGE_DAYS, publicFreshnessCutoff } from "@/lib/gemlabPublic";
import { ArrowSquareOut, Certificate, Flask, Info, MagnifyingGlass, WarningCircle } from "@/components/icons";
import { CertificateStandingBadge, RequestStatusBadge } from "@/components/certification/badges";
import { RefreshAllButton } from "@/components/certification/RefreshAllButton";

const SHOW_OPTIONS = [
  { value: "", label: "Everything" },
  { value: "valid", label: "Valid certificates" },
  { value: "attention", label: "Certificates needing attention" },
  { value: "open", label: "Requests in progress" },
  { value: "past", label: "Past requests" },
] as const;
type Show = (typeof SHOW_OPTIONS)[number]["value"];

const LIMIT = 200;

/**
 * Every lab certificate linked to an item, and every certification request,
 * for this business — read from the ERP's stored copy (this page never
 * calls the lab; "Refresh all" does, on demand).
 *
 * Who sees it: canViewCertification (Owner, Admin, Manager, Sales,
 * Accountant). Like the inventory list it is company-wide — every branch's
 * items — because stock itself is visible company-wide; changing anything
 * still happens on the item, where branch scoping applies.
 */
export default async function CertificationPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; q?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canViewCertification(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const params = await searchParams;
  const show: Show = SHOW_OPTIONS.some((o) => o.value === params.show) ? (params.show as Show) : "";
  const q = (params.q ?? "").trim().slice(0, 80);
  const businessId = session.businessId;

  const itemSearch: Prisma.InventoryItemWhereInput | undefined = q
    ? { OR: [{ sku: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] }
    : undefined;

  const linkWhere: Prisma.GemLabCertificateLinkWhereInput = {
    businessId,
    ...(show === "valid" ? VALID_LINK_WHERE : show === "attention" ? ATTENTION_LINK_WHERE : {}),
    ...(q
      ? { AND: [{ OR: [{ certificateNumber: { contains: q, mode: "insensitive" } }, { inventoryItem: itemSearch }] }] }
      : {}),
  };
  const requestWhere: Prisma.GemLabSubmissionWhereInput = {
    businessId,
    ...(show === "open" ? OPEN_REQUEST_WHERE : show === "past" ? { NOT: OPEN_REQUEST_WHERE } : {}),
    ...(q ? { OR: [{ sampleNumber: { contains: q, mode: "insensitive" } }, { inventoryItem: itemSearch }] } : {}),
  };

  const wantLinks = show === "" || show === "valid" || show === "attention";
  const wantRequests = show === "" || show === "open" || show === "past";

  const [integrations, links, requests, validCount, attentionCount, openCount, staleCount, business] = await Promise.all([
    connectedLabs(businessId),
    wantLinks
      ? db.gemLabCertificateLink.findMany({
          where: linkWhere,
          include: {
            linkedBy: { select: { name: true } },
            inventoryItem: { select: { id: true, sku: true, name: true, branch: { select: { name: true } } } },
          },
          orderBy: [{ linkedAt: "desc" }],
          take: LIMIT,
        })
      : Promise.resolve([]),
    wantRequests
      ? db.gemLabSubmission.findMany({
          where: requestWhere,
          include: {
            requestedBy: { select: { name: true } },
            inventoryItem: { select: { id: true, sku: true, name: true, branch: { select: { name: true } } } },
          },
          // Without a filter, only what's still in progress is worth the space — finished ones live under "Past requests".
          ...(show === "" && !q ? { where: { ...requestWhere, ...OPEN_REQUEST_WHERE } } : {}),
          orderBy: [{ createdAt: "desc" }],
          take: LIMIT,
        })
      : Promise.resolve([]),
    db.gemLabCertificateLink.count({ where: { businessId, ...VALID_LINK_WHERE } }),
    db.gemLabCertificateLink.count({ where: { businessId, ...ATTENTION_LINK_WHERE } }),
    db.gemLabSubmission.count({ where: { businessId, ...OPEN_REQUEST_WHERE } }),
    db.gemLabCertificateLink.count({
      where: { businessId, ...VALID_LINK_WHERE, lastSyncedAt: { lt: publicFreshnessCutoff() } },
    }),
    db.business.findUnique({ where: { id: businessId }, select: { showGemLabStaffLink: true } }),
  ]);

  const labs = toConnectedLabs(integrations);
  const access = combineGemLabAccess(labs);
  const severalLabs = labs.length > 1;
  // The oldest one: "everything was checked by" is only as good as the lab checked longest ago.
  const lastRefreshAt = integrations.every((i) => i.lastRefreshAt)
    ? integrations.map((i) => i.lastRefreshAt!).sort((a, b) => a.getTime() - b.getTime())[0]
    : undefined;
  const isOwner = canManageIntegrations(session.roles);
  const canRefreshAll = canRefreshAllCertification(session.roles) && access.state === "ready";
  // Same three conditions as the "Gem Research Lab" menu entry (see (app)/layout.tsx); this page is already gated by canViewCertification.
  const labSystemUrl = business?.showGemLabStaffLink ? gemLabStaffAppUrl() : null;
  const filtered = Boolean(show || q);
  const nothingStored = validCount + attentionCount + openCount === 0 && links.length === 0 && requests.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="page-title">Certification</h1>
          <p className="mt-1 text-sm text-stone-500">
            Lab certificates linked to your items, and stones you&apos;ve sent to a lab.
          </p>
          {lastRefreshAt && (
            <p className="mt-1 text-xs text-stone-500">
              Last checked with {severalLabs ? "your labs" : "the lab"} {formatDateTime(lastRefreshAt)}
            </p>
          )}
          {severalLabs && <p className="mt-1 text-xs text-stone-500">Connected: {labs.map((lab) => lab.name).join(", ")}</p>}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Link href="/certificates" className="btn-secondary min-h-[44px] print:hidden">
            All papers and soft copies
          </Link>
          {labSystemUrl && (
            <a href={labSystemUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary min-h-[44px] print:hidden">
              <Flask size={16} aria-hidden="true" />
              Open lab system
              <ArrowSquareOut size={14} aria-hidden="true" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
          {canRefreshAll && <RefreshAllButton />}
        </div>
      </div>

      {/* Connection state */}
      {access.state === "not_configured" && (
        <Banner tone="neutral">
          Lab certification isn&apos;t switched on for this server yet{isOwner ? " — see Settings." : "."}
        </Banner>
      )}
      {access.state === "not_connected" && (
        <Banner tone="neutral">
          {isOwner ? (
            <>
              <Link href="/settings" className="font-medium text-brand-700 underline hover:no-underline">
                Connect a lab in Settings
              </Link>{" "}
              to link lab certificates to your items and send stones to the lab.
            </>
          ) : (
            "No lab is connected for this business yet — the Owner can connect one in Settings."
          )}
        </Banner>
      )}
      {access.state === "needs_attention" && (
        <Banner tone="error">
          The lab no longer accepts this business&apos;s key, so nothing here can be checked or refreshed.{" "}
          {isOwner ? (
            <Link href="/settings" className="font-medium underline hover:no-underline">
              Paste a new key in Settings.
            </Link>
          ) : (
            "Ask the Owner to reconnect it in Settings."
          )}
        </Banner>
      )}
      {access.state === "ready" &&
        labs
          .filter((lab) => lab.access.state === "needs_attention")
          .map((lab) => (
            <Banner key={lab.connectionId} tone="error">
              {lab.name} no longer accepts this business&apos;s key, so its certificates can&apos;t be checked or refreshed.{" "}
              {isOwner ? (
                <Link href="/settings" className="font-medium underline hover:no-underline">
                  Paste a new key in Settings.
                </Link>
              ) : (
                "Ask the Owner to reconnect it in Settings."
              )}
            </Banner>
          ))}
      {access.state === "ready" &&
        staleNoticesFor(integrations).map((text) => (
          <Banner key={text} tone="warning">
            {text}
          </Banner>
        ))}
      {labs
        .filter(({ access: a }) => a.state === "ready" && (!a.canLookupCertificates || !a.canSendRequests || !a.canReadRequests))
        .map((lab) => (
          <Banner key={lab.connectionId} tone="warning">
            {severalLabs && `${lab.name}: `}
            {!lab.access.canLookupCertificates
              ? "This key can't look up certificates — ask the lab for a new key with certificate access."
              : "This key can look up certificates but can't send or follow certification requests — ask the lab for a new key with request access if you need that."}
          </Banner>
        ))}
      {staleCount > 0 && (
        <Banner tone="warning">
          {staleCount} valid certificate{staleCount === 1 ? " hasn't" : "s haven't"} been checked with the lab for more than{" "}
          {PUBLIC_MAX_AGE_DAYS} days, so {staleCount === 1 ? "it is" : "they are"} hidden from your public pages until the next
          successful refresh.
        </Banner>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatLink href="/certification?show=valid" label="Valid certificates" value={validCount} active={show === "valid"} />
        <StatLink
          href="/certification?show=attention"
          label="Needing attention"
          value={attentionCount}
          active={show === "attention"}
          alert={attentionCount > 0}
        />
        <StatLink href="/certification?show=open" label="Requests in progress" value={openCount} active={show === "open"} />
      </div>

      <form className="card flex flex-wrap items-end gap-3 print:hidden" action="/certification" role="search">
        <div className="min-w-0 flex-1 basis-56">
          <label className="label" htmlFor="certification-q">
            Search
          </label>
          <input
            id="certification-q"
            className="input min-h-[44px]"
            name="q"
            defaultValue={q}
            placeholder="Certificate number, SKU or item name"
            maxLength={80}
          />
        </div>
        <div className="min-w-0 basis-72">
          <label className="label" htmlFor="certification-show">
            Show
          </label>
          <select id="certification-show" className="input min-h-[44px]" name="show" defaultValue={show}>
            {SHOW_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn-secondary min-h-[44px]">
          <MagnifyingGlass size={16} aria-hidden="true" />
          Filter
        </button>
        {filtered && (
          <Link href="/certification" className="btn-secondary min-h-[44px]">
            Clear
          </Link>
        )}
      </form>

      {nothingStored && !filtered ? (
        <div className="card flex flex-col items-center px-6 py-10 text-center">
          <Certificate size={36} className="text-brand-400" aria-hidden="true" />
          <h2 className="section-title mt-3">No lab certificates yet</h2>
          <p className="mt-2 max-w-md text-sm text-stone-500">
            Open an item in{" "}
            <Link href="/inventory" className="font-medium text-brand-700 underline hover:no-underline">
              Inventory
            </Link>{" "}
            and use its &ldquo;Lab certificates&rdquo; card to link a certificate you already have, or to send the stone to the
            lab.
          </p>
        </div>
      ) : (
        <>
          {wantRequests && (requests.length > 0 || show === "open" || show === "past") && (
            <section className="card" aria-labelledby="requests-heading">
              <h2 id="requests-heading" className="section-title">
                {show === "past" ? "Past requests" : filtered && show !== "open" ? "Requests" : "Requests in progress"}
                <span className="ml-2 text-sm font-normal text-stone-500">({requests.length})</span>
              </h2>
              {requests.length === 0 ? (
                <p className="py-6 text-center text-sm text-stone-500">No requests match.</p>
              ) : (
                <ul className="mt-2 divide-y divide-stone-100">
                  {requests.map((row) => {
                    const request = toRequestView(row);
                    return (
                      <li key={row.id} className="grid grid-cols-1 gap-x-4 gap-y-1.5 py-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_7.5rem] md:items-center">
                        <ItemCell item={row.inventoryItem} />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink-900 [overflow-wrap:anywhere]">{requestStatusText(request)}</p>
                          <p className="text-xs text-stone-500">
                            {request.typeLabel} · {labShortName(request.laboratoryName)} · requested {request.requestedOn} by {request.requestedBy}
                          </p>
                        </div>
                        <div className="md:justify-self-end">
                          <RequestStatusBadge status={request.status} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {wantLinks && (
            <section className="card" aria-labelledby="certificates-heading">
              <h2 id="certificates-heading" className="section-title">
                Linked certificates
                <span className="ml-2 text-sm font-normal text-stone-500">({links.length})</span>
              </h2>
              {links.length === 0 ? (
                <p className="py-6 text-center text-sm text-stone-500">
                  {filtered ? "No certificates match your search or filter." : "No certificates are linked to an item yet."}
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-stone-100">
                  {links.map((row) => {
                    const certificate = toCertificateView(row);
                    return (
                      <li
                        key={row.id}
                        className="grid grid-cols-1 gap-x-4 gap-y-1.5 py-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_9.5rem_9rem] md:items-center"
                      >
                        <ItemCell item={row.inventoryItem} />
                        <div className="min-w-0">
                          <p className="font-mono text-sm font-semibold text-ink-900 [overflow-wrap:anywhere]">
                            {certificate.certificateNumber}
                          </p>
                          <p className="text-xs text-stone-500">
                            {certificate.typeLabel} · {labShortName(certificate.laboratoryName)}
                            {certificate.issuedOn && <> · issued {certificate.issuedOn}</>} · checked {certificate.lastChecked}
                          </p>
                          {certificate.standing === "replaced" && certificate.supersededBy && (
                            <p className="text-xs text-amber-800">Replaced by {certificate.supersededBy}</p>
                          )}
                        </div>
                        <div>
                          <CertificateStandingBadge standing={certificate.standing} />
                        </div>
                        <div className="md:justify-self-end">
                          {certificate.verificationUrl ? (
                            <a
                              href={certificate.verificationUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-brand-700 hover:underline print:hidden"
                            >
                              <ArrowSquareOut size={16} aria-hidden="true" />
                              Verify online
                              <span className="sr-only">
                                {" "}
                                certificate {certificate.certificateNumber} (opens the lab&apos;s website in a new tab)
                              </span>
                            </a>
                          ) : (
                            <span className="text-xs text-stone-400 print:hidden">No verify link</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {links.length === LIMIT && (
                <p className="mt-3 text-xs text-stone-500">Showing the {LIMIT} most recent — search to find older ones.</p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function ItemCell({ item }: { item: { id: string; sku: string; name: string; branch: { name: string } } }) {
  return (
    <div className="min-w-0">
      <Link
        href={`/inventory/${item.id}`}
        className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 hover:underline md:min-h-0 [overflow-wrap:anywhere]"
      >
        {item.sku} — {item.name}
      </Link>
      <p className="text-xs text-stone-500">{item.branch.name}</p>
    </div>
  );
}

function Banner({ tone, children }: { tone: "neutral" | "warning" | "error"; children: React.ReactNode }) {
  const styles = {
    neutral: "border-stone-200 bg-stone-50 text-stone-700",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
    error: "border-red-200 bg-red-50 text-red-800",
  }[tone];
  const Icon = tone === "neutral" ? Info : WarningCircle;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${styles}`}>
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p className="min-w-0">{children}</p>
    </div>
  );
}

function StatLink({
  href,
  label,
  value,
  active,
  alert = false,
}: {
  href: string;
  label: string;
  value: number;
  active: boolean;
  alert?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`card block transition hover:shadow-card-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${
        active ? "border-brand-400 ring-1 ring-brand-300" : ""
      }`}
    >
      <p className="text-xs uppercase tracking-wide text-stone-500">{label}</p>
      <p className={`mt-1 flex items-center gap-2 font-display text-2xl font-semibold ${alert ? "text-red-700" : "text-ink-900"}`}>
        {value}
        {alert && <WarningCircle size={20} weight="bold" aria-hidden="true" />}
      </p>
    </Link>
  );
}
