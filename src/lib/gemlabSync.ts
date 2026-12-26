import "server-only";
import { Prisma, type GemLabCertificateLink, type GemLabIntegration, type GemLabSubmission } from "@prisma/client";
import { db } from "./db";
import { notifyStaff } from "./notifications";
import {
  BACKGROUND,
  GemLabApiError,
  STATUS_BATCH_SIZE,
  getCertificateStatuses,
  getSubmission,
  listSubmissions,
  type CallOptions,
  type GemLabErrorKind,
} from "./gemlabApi";
import {
  OPEN_SUBMISSION_STATUSES,
  VALID_CERTIFICATE_STATUSES,
  labShortName,
  safeVerificationUrl,
  type GemLabCertificate,
  type GemLabSubmissionRecord,
} from "./gemlabContract";
import {
  DEFAULT_LABORATORY_NAME,
  apiKeyOf,
  connectedLabs,
  describeGemLabAccess,
  identifyLab,
  markGemLabKeyRejected,
  notifyCertificationManagers,
  refreshGemLabAccess,
} from "./gemlab";
import { labJustTookStoneIn, markStoneAtLab } from "./gemlabCustody";
import { canOpen } from "./tools";

/**
 * Keeps the ERP's stored copies of lab certificates and certification
 * requests true to what each lab says — used by the scheduled refresh
 * (src/app/api/cron/gemlab-refresh), by "Refresh" on an item and by
 * "Refresh all" on the Certification page.
 *
 * TENANCY: every function here takes an explicit businessId and puts it in
 * every single query. That is not belt-and-braces — the scheduled refresh
 * runs with no session cookie, so the Prisma tenant extension (src/lib/db.ts)
 * is a no-op there and an unscoped query would read or write every
 * business's rows at once (the exact bug two earlier cron routes in this
 * repo had). When called from a logged-in request the extension adds the
 * same businessId again, which is harmless.
 *
 * LABS: a business can have several, and a key only sees its own lab's
 * certificates — so every read below is also limited to the rows of the lab
 * being asked. Without that, one lab saying "I don't know that number"
 * would withdraw another lab's perfectly good certificate.
 *
 * TRUST: the lab's answers decide what gets stored, but only for rows this
 * business already owns. A certification request the lab lists that we have
 * no row for is ignored, never imported — the lab's list is scoped to the
 * laboratory, which may serve more than one ERP business.
 */

function verificationConfig() {
  return {
    apiBaseUrl: process.env.GEMLAB_API_BASE_URL,
    extraHosts: process.env.GEMLAB_VERIFY_HOSTS,
    allowLocalHttp: process.env.NODE_ENV !== "production",
  };
}

/** The laboratory a call was made to — what a stored row is stamped with. */
export type Lab = { laboratoryId: string | null; laboratoryName: string | null };

/** The columns a certificate from the lab maps onto — the single place a lab payload becomes stored data. */
export function certificateSnapshot(certificate: GemLabCertificate, lab: Lab, now: Date) {
  return {
    certificateNumber: certificate.certificateNumber,
    type: certificate.type,
    status: certificate.status,
    issuedAt: certificate.issuedAt,
    statusChangedAt: certificate.statusChangedAt,
    supersededByCertificateNumber: certificate.supersededByCertificateNumber,
    verificationUrl: safeVerificationUrl(certificate.verificationUrlRaw, verificationConfig()),
    laboratoryId: lab.laboratoryId,
    laboratoryName: certificate.laboratoryName || lab.laboratoryName || DEFAULT_LABORATORY_NAME,
    subject: certificate.subject as unknown as Prisma.InputJsonObject,
    lastSyncedAt: now,
    missingAtLabSince: null,
  };
}

export function submissionSnapshot(submission: GemLabSubmissionRecord, now: Date) {
  return {
    status: submission.status,
    sampleNumber: submission.sampleNumber,
    certificateNumbers: submission.certificateNumbers,
    rejectionReason: submission.rejectionReason,
    remoteUpdatedAt: submission.updatedAt,
    lastSyncedAt: now,
  };
}

/**
 * Stores the lab's current view of a request, guarded on the status we last
 * read (so two refreshes at once can't both act on the same change) and, in
 * the same transaction, moves the stone to the lab if this is the news that
 * it arrived. Returns whether our copy was the one updated.
 */
export async function storeSubmissionNews(row: GemLabSubmission, remote: GemLabSubmissionRecord, now: Date): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const updated = await tx.gemLabSubmission.updateMany({
      where: { id: row.id, businessId: row.businessId, status: row.status },
      data: submissionSnapshot(remote, now),
    });
    if (updated.count !== 1) return false;
    if (labJustTookStoneIn(row.status, remote.status)) {
      await markStoneAtLab(tx, row, { sampleNumber: remote.sampleNumber, at: remote.updatedAt });
    }
    return true;
  });
}

type ItemLabel = { id: string; sku: string; name: string };

/** Where its people open the piece: a free shop has no stock pages. */
async function pieceHref(businessId: string, itemId: string): Promise<string> {
  const business = await db.business.findUnique({ where: { id: businessId }, select: { tools: true } });
  return business && !canOpen(business.tools, "/inventory") ? `/my-shop/${itemId}` : `/inventory/${itemId}`;
}

async function itemLabel(businessId: string, inventoryItemId: string): Promise<ItemLabel> {
  const item = await db.inventoryItem.findFirst({
    where: { id: inventoryItemId, businessId },
    select: { id: true, sku: true, name: true },
  });
  return item ?? { id: inventoryItemId, sku: "an item", name: "" };
}

const describe = (item: ItemLabel) => (item.name ? `${item.sku} — ${item.name}` : item.sku);

/* ------------------------------------------------------------------ */
/* Certificates                                                         */
/* ------------------------------------------------------------------ */

export type CertificateRefreshSummary = {
  checked: number;
  changed: number;
  noLongerValid: number;
  missing: number;
  replacementsLinked: number;
};

export const emptyCertificateSummary = (): CertificateRefreshSummary => ({
  checked: 0,
  changed: 0,
  noLongerValid: 0,
  missing: 0,
  replacementsLinked: 0,
});

/**
 * Applies what the lab said about one linked certificate. The status
 * transition is written with a compare-and-set (`where: { status: <old> }`)
 * so that when two refreshes overlap, exactly one of them "wins" the change
 * and sends the notification.
 */
export async function applyCertificate(
  businessId: string,
  link: GemLabCertificateLink,
  certificate: GemLabCertificate,
  lab: Lab,
  now: Date,
  summary: CertificateRefreshSummary,
) {
  const snapshot = certificateSnapshot(certificate, lab, now);
  const wasValid = VALID_CERTIFICATE_STATUSES.includes(link.status) && link.missingAtLabSince === null;
  const isValid = VALID_CERTIFICATE_STATUSES.includes(snapshot.status);

  const updated = await db.gemLabCertificateLink.updateMany({
    where: { id: link.id, businessId, status: link.status },
    // The number itself never changes on refresh — the link stays the row it was.
    data: { ...snapshot, certificateNumber: link.certificateNumber },
  });
  summary.checked++;
  if (updated.count === 0) return; // another refresh got there first
  if (snapshot.status !== link.status) summary.changed++;

  if (wasValid && !isValid) {
    summary.noLongerValid++;
    const item = await itemLabel(businessId, link.inventoryItemId);
    const revoked = snapshot.status === "REVOKED";
    await notifyCertificationManagers(
      businessId,
      `${labShortName(snapshot.laboratoryName)} certificate ${revoked ? "revoked" : "replaced"}`,
      revoked
        ? `${link.certificateNumber} on ${describe(item)} has been revoked by the lab. It no longer shows on your public pages or new invoices.`
        : `${link.certificateNumber} on ${describe(item)} has been replaced by the lab${
            snapshot.supersededByCertificateNumber ? ` with ${snapshot.supersededByCertificateNumber}` : ""
          }. The old one no longer shows on your public pages.`,
      await pieceHref(businessId, link.inventoryItemId),
    );
  }
}

export async function markMissing(businessId: string, link: GemLabCertificateLink, now: Date, summary: CertificateRefreshSummary) {
  summary.checked++;
  const flagged = await db.gemLabCertificateLink.updateMany({
    where: { id: link.id, businessId, missingAtLabSince: null },
    data: { missingAtLabSince: now },
  });
  if (flagged.count === 0) return;
  summary.missing++;
  const item = await itemLabel(businessId, link.inventoryItemId);
  await notifyCertificationManagers(
    businessId,
    `${labShortName(link.laboratoryName)} certificate no longer listed`,
    `The lab no longer lists ${link.certificateNumber} (on ${describe(item)}). It has been hidden from your public pages — check with the lab.`,
    await pieceHref(businessId, link.inventoryItemId),
  );
}

/**
 * When the lab replaces a certificate it tells us the new number. Link that
 * one to the same item automatically, so the item never sits there with
 * only a "Replaced" certificate while its valid replacement goes unnoticed.
 */
async function linkReplacements(
  businessId: string,
  apiKey: string,
  lab: Lab,
  itemId: string | undefined,
  options: CallOptions,
  now: Date,
  summary: CertificateRefreshSummary,
) {
  const superseded = await db.gemLabCertificateLink.findMany({
    where: {
      businessId,
      laboratoryId: lab.laboratoryId,
      status: "SUPERSEDED",
      supersededByCertificateNumber: { not: null },
      ...(itemId ? { inventoryItemId: itemId } : {}),
    },
    select: { inventoryItemId: true, supersededByCertificateNumber: true },
    take: STATUS_BATCH_SIZE,
  });
  if (superseded.length === 0) return;

  const wanted = superseded.map((s) => s.supersededByCertificateNumber!);
  const alreadyLinked = await db.gemLabCertificateLink.findMany({
    where: { businessId, certificateNumber: { in: wanted, mode: "insensitive" } },
    select: { certificateNumber: true },
  });
  const have = new Set(alreadyLinked.map((l) => l.certificateNumber.toLowerCase()));
  const toFetch = superseded.filter((s) => !have.has(s.supersededByCertificateNumber!.toLowerCase()));
  if (toFetch.length === 0) return;

  const { certificates } = await getCertificateStatuses(
    apiKey,
    [...new Set(toFetch.map((s) => s.supersededByCertificateNumber!))],
    options,
  );
  for (const certificate of certificates) {
    const origin = toFetch.find(
      (s) => s.supersededByCertificateNumber!.toLowerCase() === certificate.certificateNumber.toLowerCase(),
    );
    if (!origin) continue;
    const created = await createLinkIfAbsent(businessId, origin.inventoryItemId, certificate, lab, now, {
      linkedByStaffId: null,
      submissionId: null,
    });
    if (created) summary.replacementsLinked++;
  }
}

/** Creates a link unless that certificate number is already linked somewhere in this business; returns whether it created one. */
export async function createLinkIfAbsent(
  businessId: string,
  inventoryItemId: string,
  certificate: GemLabCertificate,
  lab: Lab,
  now: Date,
  origin: { linkedByStaffId: string | null; submissionId: string | null },
): Promise<GemLabCertificateLink | null> {
  const existing = await db.gemLabCertificateLink.findFirst({
    where: { businessId, certificateNumber: { equals: certificate.certificateNumber, mode: "insensitive" } },
    select: { id: true, publicCheck: true, inventoryItemId: true },
  });
  // Put there earlier by its QR alone: now the lab itself says whose it is.
  if (existing?.publicCheck && existing.inventoryItemId === inventoryItemId) {
    return db.gemLabCertificateLink.update({ where: { id: existing.id, businessId }, data: { ...certificateSnapshot(certificate, lab, now), publicCheck: false, submissionId: origin.submissionId } });
  }
  if (existing) return null;
  try {
    return await db.gemLabCertificateLink.create({
      data: {
        businessId,
        inventoryItemId,
        ...certificateSnapshot(certificate, lab, now),
        linkedByStaffId: origin.linkedByStaffId,
        submissionId: origin.submissionId,
      },
    });
  } catch (err) {
    // Lost a race with another request linking the same number — the unique
    // constraint did its job; treat it the same as "already linked".
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return null;
    throw err;
  }
}

/**
 * Refreshes this business's certificates from one lab (all of them, or one
 * item's) in batches of 100 via POST /certificates/status.
 */
export async function refreshCertificateLinks(
  businessId: string,
  apiKey: string,
  lab: Lab,
  scope: { itemId?: string },
  options: CallOptions,
): Promise<CertificateRefreshSummary> {
  const summary = emptyCertificateSummary();
  const now = new Date();

  const links = await db.gemLabCertificateLink.findMany({
    where: { businessId, laboratoryId: lab.laboratoryId, ...(scope.itemId ? { inventoryItemId: scope.itemId } : {}) },
    orderBy: { lastSyncedAt: "asc" },
  });

  for (let i = 0; i < links.length; i += STATUS_BATCH_SIZE) {
    const batch = links.slice(i, i + STATUS_BATCH_SIZE);
    const { certificates, notFound } = await getCertificateStatuses(
      apiKey,
      batch.map((l) => l.certificateNumber),
      options,
    );
    const byNumber = new Map(certificates.map((c) => [c.certificateNumber.toLowerCase(), c]));
    const missing = new Set(notFound.map((n) => n.toLowerCase()));

    for (const link of batch) {
      const key = link.certificateNumber.toLowerCase();
      const certificate = byNumber.get(key);
      if (certificate) await applyCertificate(businessId, link, certificate, lab, now, summary);
      else if (missing.has(key)) await markMissing(businessId, link, now, summary);
      // Neither returned nor reported missing (e.g. its entry was malformed):
      // leave the stored copy and its last-checked time exactly as they were.
    }
  }

  await linkReplacements(businessId, apiKey, lab, scope.itemId, options, now, summary);
  return summary;
}

/* ------------------------------------------------------------------ */
/* Certification requests                                               */
/* ------------------------------------------------------------------ */

export type RequestRefreshSummary = { checked: number; changed: number; certified: number; certificatesLinked: number };

const emptyRequestSummary = (): RequestRefreshSummary => ({ checked: 0, changed: 0, certified: 0, certificatesLinked: 0 });

const REQUEST_NEWS: Partial<Record<GemLabSubmission["status"], (item: string, s: GemLabSubmissionRecord, lab: string) => { title: string; body: string }>> = {
  RECEIVED: (item, s, lab) => ({
    title: `${lab} received your item`,
    body: `${item} has arrived at the lab${s.sampleNumber ? ` (sample ${s.sampleNumber})` : ""}.`,
  }),
  CERTIFIED: (item, s, lab) => ({
    title: `${lab} certified your item`,
    body: `${item} has been certified${
      s.certificateNumbers.length ? ` — ${s.certificateNumbers.join(", ")}` : ""
    }. The certificate is linked to the item automatically. When the stone is back in the shop, press “Stone is back” on its page.`,
  }),
  REJECTED: (item, s, lab) => ({
    title: `${lab} couldn't certify your item`,
    body: `${item}: ${s.rejectionReason || "the lab rejected this request"}.`,
  }),
};

/**
 * Applies the lab's current view of one request we already hold a row for,
 * and — once it is CERTIFIED — links its certificate(s) to the item.
 */
async function applySubmission(
  businessId: string,
  apiKey: string,
  lab: Lab,
  row: GemLabSubmission,
  remote: GemLabSubmissionRecord,
  options: CallOptions,
  now: Date,
  summary: RequestRefreshSummary,
) {
  summary.checked++;
  const statusChanged = (await storeSubmissionNews(row, remote, now)) && remote.status !== row.status;

  if (statusChanged) {
    summary.changed++;
    if (remote.status === "CERTIFIED") summary.certified++;
    const news = REQUEST_NEWS[remote.status];
    if (news) {
      const item = await itemLabel(businessId, row.inventoryItemId);
      const { title, body } = news(describe(item), remote, labShortName(row.laboratoryName));
      const link = `/inventory/${row.inventoryItemId}`;
      // The person who sent it, plus Owner/Admin for the outcomes that matter to the business.
      const requester = await db.staff.findFirst({
        where: { id: row.requestedByStaffId, businessId, active: true },
        select: { id: true, role: true },
      });
      const requesterIsManager = requester ? ["OWNER", "ADMIN"].includes(requester.role) : false;
      if (requester && !requesterIsManager) {
        await notifyStaff(requester.id, "CERTIFICATION_UPDATE", title, body, link).catch(() => {});
      }
      if (remote.status !== "RECEIVED" || requesterIsManager) {
        await notifyCertificationManagers(businessId, title, body, link);
      }
    }
  }

  if (remote.status === "CERTIFIED" && row.certificatesLinkedAt === null) {
    await linkCertifiedCertificates(
      businessId,
      apiKey,
      lab,
      { id: row.id, inventoryItemId: row.inventoryItemId, certificateNumbers: remote.certificateNumbers },
      options,
      now,
      summary,
    );
  }
}

/**
 * Links a certified request's certificate(s) to its item. Runs until it has
 * fully succeeded once (certificatesLinkedAt) — so a refresh that was cut
 * off between "mark certified" and "link" heals itself on the next one —
 * and never again after that, so a certificate someone deliberately unlinks
 * afterwards isn't quietly linked back.
 */
async function linkCertifiedCertificates(
  businessId: string,
  apiKey: string,
  lab: Lab,
  row: { id: string; inventoryItemId: string; certificateNumbers: string[] },
  options: CallOptions,
  now: Date,
  summary: RequestRefreshSummary,
) {
  const numbers = row.certificateNumbers.slice(0, STATUS_BATCH_SIZE);
  if (numbers.length === 0) return; // certified, but the lab hasn't told us a number yet — try again next time

  const alreadyLinked = async () => {
    const linked = await db.gemLabCertificateLink.findMany({
      where: { businessId, certificateNumber: { in: numbers, mode: "insensitive" } },
      select: { certificateNumber: true },
    });
    return new Set(linked.map((l) => l.certificateNumber.toLowerCase()));
  };

  const alreadyLinkedBefore = await alreadyLinked();
  const toLink = numbers.filter((n) => !alreadyLinkedBefore.has(n.toLowerCase()));
  if (toLink.length > 0) {
    const { certificates } = await getCertificateStatuses(apiKey, toLink, options);
    for (const certificate of certificates) {
      const created = await createLinkIfAbsent(businessId, row.inventoryItemId, certificate, lab, now, {
        linkedByStaffId: null,
        submissionId: row.id,
      });
      if (created) summary.certificatesLinked++;
    }
  }

  const have = toLink.length > 0 ? await alreadyLinked() : alreadyLinkedBefore;
  if (numbers.every((n) => have.has(n.toLowerCase()))) {
    await db.gemLabSubmission.updateMany({
      where: { id: row.id, businessId, certificatesLinkedAt: null },
      data: { certificatesLinkedAt: now },
    });
  }
}

/** How far back before the last-seen change to ask again, so nothing that changed "at the same moment" is skipped. */
const WATERMARK_OVERLAP_MS = 5 * 60 * 1000;
/** 20 pages × 100 = 2,000 changed requests per run — far beyond real volume; a guard against a cursor that never ends. */
const MAX_REQUEST_PAGES = 20;

/**
 * Scheduled path: walk GET /submissions?updatedSince=<watermark> and apply
 * changes to the requests this business holds. The watermark only ever
 * advances to a timestamp the LAB reported, never to our own clock.
 */
async function refreshRequestsSince(
  integration: GemLabIntegration,
  apiKey: string,
  lab: Lab,
  options: CallOptions,
): Promise<RequestRefreshSummary> {
  const businessId = integration.businessId;
  const ours = { businessId, laboratoryId: lab.laboratoryId };
  const summary = emptyRequestSummary();
  const now = new Date();

  const anyRows = await db.gemLabSubmission.count({ where: ours });
  if (anyRows === 0) return summary;

  const updatedSince = integration.requestsSyncedThrough
    ? new Date(integration.requestsSyncedThrough.getTime() - WATERMARK_OVERLAP_MS)
    : null;
  let newest = integration.requestsSyncedThrough;
  let cursor: string | null = null;

  for (let page = 0; page < MAX_REQUEST_PAGES; page++) {
    const result = await listSubmissions(apiKey, { updatedSince, cursor, limit: 100 }, options);
    if (result.submissions.length > 0) {
      const rows = await db.gemLabSubmission.findMany({
        where: { ...ours, gemlabSubmissionId: { in: result.submissions.map((s) => s.id) } },
      });
      const byRemoteId = new Map(rows.map((r) => [r.gemlabSubmissionId, r]));
      for (const remote of result.submissions) {
        if (remote.updatedAt && (!newest || remote.updatedAt > newest)) newest = remote.updatedAt;
        const row = byRemoteId.get(remote.id);
        // Not one of ours (another business using the same lab) — ignore, never import.
        if (!row) continue;
        await applySubmission(businessId, apiKey, lab, row, remote, options, now, summary);
      }
    }
    cursor = result.nextCursor;
    if (!cursor) break;
  }

  // Certified earlier but its certificate never got linked (a run cut short,
  // or the certificate wasn't readable yet) — finish the job from the stored numbers.
  const unlinked = await db.gemLabSubmission.findMany({
    where: { ...ours, status: "CERTIFIED", certificatesLinkedAt: null },
    select: { id: true, inventoryItemId: true, certificateNumbers: true },
    take: 20,
  });
  for (const row of unlinked) {
    await linkCertifiedCertificates(businessId, apiKey, lab, row, options, now, summary);
  }

  // The list said nothing else changed, so every still-open request is confirmed as of now.
  await db.gemLabSubmission.updateMany({
    where: { ...ours, status: { in: [...OPEN_SUBMISSION_STATUSES] } },
    data: { lastSyncedAt: now },
  });
  if (newest && newest.getTime() !== integration.requestsSyncedThrough?.getTime()) {
    await db.gemLabIntegration.updateMany({
      where: { id: integration.id, businessId },
      data: { requestsSyncedThrough: newest },
    });
  }
  return summary;
}

/** On-demand path for one item: GET each of its open (or certified-but-not-yet-linked) requests directly. */
async function refreshItemRequests(
  businessId: string,
  apiKey: string,
  lab: Lab,
  itemId: string,
  options: CallOptions,
): Promise<RequestRefreshSummary> {
  const summary = emptyRequestSummary();
  const now = new Date();
  const rows = await db.gemLabSubmission.findMany({
    where: {
      businessId,
      laboratoryId: lab.laboratoryId,
      inventoryItemId: itemId,
      OR: [{ status: { in: [...OPEN_SUBMISSION_STATUSES] } }, { status: "CERTIFIED", certificatesLinkedAt: null }],
    },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  for (const row of rows) {
    const remote = await getSubmission(apiKey, row.gemlabSubmissionId, options);
    await applySubmission(businessId, apiKey, lab, row, remote, options, now, summary);
  }
  return summary;
}

/* ------------------------------------------------------------------ */
/* Orchestration                                                        */
/* ------------------------------------------------------------------ */

export type RefreshFailure = "NOT_CONNECTED" | "KEY_REJECTED" | "NO_ACCESS" | "RATE_LIMITED" | "UNREACHABLE" | "UNEXPECTED_ANSWER";

export type RefreshResult =
  | { ok: true; certificates: CertificateRefreshSummary; requests: RequestRefreshSummary }
  | { ok: false; reason: RefreshFailure; /** Set when the business has other labs too, so the message can say which one. */ laboratoryName?: string };

function failureFor(kind: GemLabErrorKind): RefreshFailure {
  switch (kind) {
    case "unauthorized":
      return "KEY_REJECTED";
    case "forbidden":
      return "NO_ACCESS";
    case "rate_limited":
      return "RATE_LIMITED";
    case "malformed":
    case "invalid":
    case "conflict":
    case "not_found":
      return "UNEXPECTED_ANSWER";
    default:
      return "UNREACHABLE";
  }
}

/** Plain-words version of a refresh failure, for staff. */
export const REFRESH_FAILURE_MESSAGES: Record<RefreshFailure, string> = {
  NOT_CONNECTED: "No lab is connected for this business.",
  KEY_REJECTED: "The lab no longer accepts this business's key — an Owner needs to reconnect it in Settings.",
  NO_ACCESS: "This key doesn't have the access needed for that — ask the lab for a new key.",
  RATE_LIMITED: "The lab is busy right now — showing the last known status. Try again in a minute.",
  UNREACHABLE: "Couldn't reach the lab — showing the last known status.",
  UNEXPECTED_ANSWER: "The lab's answer couldn't be read — showing the last known status.",
};

export function refreshFailureMessage(failure: { reason: RefreshFailure; laboratoryName?: string }): string {
  const message = REFRESH_FAILURE_MESSAGES[failure.reason] ?? REFRESH_FAILURE_MESSAGES.UNREACHABLE;
  return failure.laboratoryName ? `${failure.laboratoryName}: ${message}` : message;
}

/** Records how a refresh ended for one business, and reacts to the two failures that need more than a note. */
async function handleFailure(integration: GemLabIntegration, err: unknown, record: boolean): Promise<RefreshFailure> {
  if (!(err instanceof GemLabApiError)) {
    // Never include the error's own properties wholesale: only its message.
    console.error(`GemLab refresh failed for business ${integration.businessId}:`, err instanceof Error ? err.message : "unknown error");
    if (record) await recordOutcome(integration, "UNREACHABLE");
    return "UNREACHABLE";
  }
  const reason = failureFor(err.kind);
  if (err.kind === "unauthorized") await markGemLabKeyRejected(integration);
  // A 403 means what we believed about this key's access is out of date — re-read it.
  if (err.kind === "forbidden") await refreshGemLabAccess(integration, { ...BACKGROUND, retries: 0 }).catch(() => {});
  if (record) await recordOutcome(integration, reason);
  return reason;
}

async function recordOutcome(integration: GemLabIntegration, failure: RefreshFailure | null) {
  const now = new Date();
  await db.gemLabIntegration.updateMany({
    where: { id: integration.id, businessId: integration.businessId },
    data: failure
      ? { lastRefreshError: failure, lastRefreshErrorAt: now }
      : { lastRefreshAt: now, lastRefreshError: null, lastRefreshErrorAt: null },
  });
}

const ACCESS_RECHECK_MS = 24 * 60 * 60 * 1000;
const REJECTED_KEY_RECHECK_MS = 60 * 60 * 1000;

/** The result of asking several labs: everything they did, and the first thing that went wrong, if anything. */
function combine(labs: GemLabIntegration[], results: RefreshResult[]): RefreshResult {
  const failed = results.findIndex((result) => !result.ok);
  if (failed >= 0) {
    const result = results[failed] as Extract<RefreshResult, { ok: false }>;
    const name = labs[failed].laboratoryName;
    return { ok: false, reason: result.reason, ...(labs.length > 1 && name ? { laboratoryName: name } : {}) };
  }
  const certificates = emptyCertificateSummary();
  const requests = emptyRequestSummary();
  for (const result of results) {
    if (!result.ok) continue;
    for (const key of Object.keys(certificates) as (keyof CertificateRefreshSummary)[]) certificates[key] += result.certificates[key];
    for (const key of Object.keys(requests) as (keyof RequestRefreshSummary)[]) requests[key] += result.requests[key];
  }
  return { ok: true, certificates, requests };
}

/**
 * Everything for ONE business, lab by lab. Never throws. One lab's rejected
 * key or outage doesn't stop the others being refreshed: each records its
 * own outcome, and the first failure is what's returned.
 */
export async function refreshBusiness(businessId: string, options: CallOptions = BACKGROUND): Promise<RefreshResult> {
  const labs = await connectedLabs(businessId);
  if (labs.length === 0) return { ok: false, reason: "NOT_CONNECTED" };
  const results: RefreshResult[] = [];
  for (const lab of labs) results.push(await refreshConnection(lab, options));
  return combine(labs, results);
}

/**
 * Everything for one business at ONE lab: its linked certificates, then its
 * requests. Never throws — a failure is returned (and recorded on the
 * integration row), so the caller's loop carries on regardless.
 */
async function refreshConnection(connection: GemLabIntegration, options: CallOptions): Promise<RefreshResult> {
  const { businessId } = connection;
  let integration = connection;
  try {
    const now = Date.now();
    if (integration.needsAttention) {
      // A rejected key stays rejected until someone replaces it — don't
      // knock on the lab's door every run, just look again about hourly in
      // case it was a mistake on their side.
      const lastLooked = Math.max(integration.attentionSince?.getTime() ?? 0, integration.lastRefreshErrorAt?.getTime() ?? 0);
      if (now - lastLooked < REJECTED_KEY_RECHECK_MS) return { ok: false, reason: "KEY_REJECTED" };
      const recheck = await refreshGemLabAccess(integration, { ...options, retries: 0 });
      if (!recheck.ok) {
        await recordOutcome(integration, failureFor(recheck.kind));
        return { ok: false, reason: failureFor(recheck.kind) };
      }
      integration = recheck.integration;
    } else if (!integration.laboratoryId || !integration.accessCheckedAt || now - integration.accessCheckedAt.getTime() > ACCESS_RECHECK_MS) {
      const recheck = await refreshGemLabAccess(integration, options);
      if (recheck.ok) integration = recheck.integration;
      else if (recheck.kind === "unauthorized") {
        await recordOutcome(integration, "KEY_REJECTED");
        return { ok: false, reason: "KEY_REJECTED" };
      } else {
        // Can't even say hello — no point trying the real calls this run.
        await recordOutcome(integration, failureFor(recheck.kind));
        return { ok: false, reason: failureFor(recheck.kind) };
      }
    }

    const access = describeGemLabAccess(integration);
    const apiKey = apiKeyOf(integration);
    const lab = labOf(integration);
    const certificates = access.canLookupCertificates
      ? await refreshCertificateLinks(businessId, apiKey, lab, {}, options)
      : emptyCertificateSummary();
    const requests =
      access.canReadRequests && access.canLookupCertificates
        ? await refreshRequestsSince(integration, apiKey, lab, options)
        : emptyRequestSummary();

    await recordOutcome(integration, null);
    return { ok: true, certificates, requests };
  } catch (err) {
    return { ok: false, reason: await handleFailure(integration, err, true) };
  }
}

/** Only for a connection that has been identified (identifyLab, or a successful access check) — a row must never be stamped with an unknown lab. */
export function labOf(integration: Pick<GemLabIntegration, "laboratoryId" | "laboratoryName">): Lab {
  if (!integration.laboratoryId) throw new Error("GemLab: this connection hasn't been identified yet");
  return { laboratoryId: integration.laboratoryId, laboratoryName: integration.laboratoryName };
}

/**
 * "Refresh" on one item: asks the lab(s) this item's certificates and
 * requests belong to. A failure here doesn't touch the integration's
 * recorded outcome (that describes the scheduled refresh) except for a
 * rejected key, which is a fact about the connection whoever discovers it.
 */
export async function refreshItem(businessId: string, itemId: string, options: CallOptions): Promise<RefreshResult> {
  const labs = await connectedLabs(businessId);
  if (labs.length === 0) return { ok: false, reason: "NOT_CONNECTED" };

  const where = { businessId, inventoryItemId: itemId };
  const [links, requests] = await Promise.all([
    db.gemLabCertificateLink.findMany({ where, select: { laboratoryId: true } }),
    db.gemLabSubmission.findMany({ where, select: { laboratoryId: true } }),
  ]);
  const involved = new Set([...links, ...requests].map((row) => row.laboratoryId));
  // A row or a connection whose lab isn't identified yet could be a pair — ask.
  const toAsk = labs.filter((lab) => !lab.laboratoryId || involved.has(lab.laboratoryId) || involved.has(null));
  if (toAsk.length === 0 && involved.size > 0) return { ok: false, reason: "NOT_CONNECTED" };

  const results = await Promise.all(toAsk.map((lab) => refreshItemAtLab(lab, itemId, options)));
  return combine(toAsk, results);
}

async function refreshItemAtLab(connection: GemLabIntegration, itemId: string, options: CallOptions): Promise<RefreshResult> {
  if (connection.needsAttention) return { ok: false, reason: "KEY_REJECTED" };
  const { businessId } = connection;
  try {
    const identified = await identifyLab(connection, options);
    if (!identified.ok) return { ok: false, reason: failureFor(identified.kind) };
    const { integration } = identified;
    const access = describeGemLabAccess(integration);
    if (!access.canLookupCertificates) return { ok: false, reason: "NO_ACCESS" };

    const apiKey = apiKeyOf(integration);
    const lab = labOf(integration);
    // Requests first: one that has just been certified adds a link, which the certificate pass then confirms.
    const requests = access.canReadRequests ? await refreshItemRequests(businessId, apiKey, lab, itemId, options) : emptyRequestSummary();
    const certificates = await refreshCertificateLinks(businessId, apiKey, lab, { itemId }, options);
    return { ok: true, certificates, requests };
  } catch (err) {
    return { ok: false, reason: await handleFailure(connection, err, false) };
  }
}

/**
 * The scheduled run: every connected business, one at a time, each inside
 * its own try/catch (in refreshBusiness) so one business's revoked key or
 * rate limit never costs another its refresh.
 */
export async function refreshAllBusinesses(): Promise<{ businessId: string; result: RefreshResult }[]> {
  // Unscoped on purpose — no session in a cron context; this is the list of tenants to loop over.
  const integrations = await db.gemLabIntegration.findMany({
    where: { enabled: true },
    distinct: ["businessId"],
    select: { businessId: true },
    orderBy: { businessId: "asc" },
  });

  const results: { businessId: string; result: RefreshResult }[] = [];
  let consecutiveUnreachable = 0;

  for (const { businessId } of integrations) {
    // Every business talks to the same GemLab host. If it didn't answer for
    // two businesses in a row it is down, not their keys — stop queueing up
    // timeouts and let the next run try again.
    if (consecutiveUnreachable >= 2) {
      await db.gemLabIntegration.updateMany({
        where: { businessId, enabled: true },
        data: { lastRefreshError: "UNREACHABLE", lastRefreshErrorAt: new Date() },
      });
      results.push({ businessId, result: { ok: false, reason: "UNREACHABLE" } });
      continue;
    }
    const result = await refreshBusiness(businessId, BACKGROUND);
    consecutiveUnreachable = !result.ok && result.reason === "UNREACHABLE" ? consecutiveUnreachable + 1 : 0;
    results.push({ businessId, result });
  }
  return results;
}
