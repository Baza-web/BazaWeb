"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { Prisma, type GemLabIntegration, type InventoryItem } from "@prisma/client";
import { db } from "@/lib/db";
import { requireSessionOrRedirect, type SessionPayload } from "@/lib/auth";
import { canChangeItemCertification, canRefreshAllCertification } from "@/lib/rbac";
import { logActivity } from "@/lib/activityLog";
import { formatDate } from "@/lib/utils";
import {
  DEFAULT_LABORATORY_NAME,
  apiKeyOf,
  combineGemLabAccess,
  connectedLabs,
  describeGemLabAccess,
  identifyLab,
  markGemLabKeyRejected,
  refreshGemLabAccess,
  toConnectedLabs,
} from "@/lib/gemlab";
import { GemLabApiError, INTERACTIVE, cancelSubmission, createSubmission, getCertificate, getSubmission } from "@/lib/gemlabApi";
import {
  CERTIFICATE_STATUS_LABELS,
  CERTIFICATE_TYPES,
  ITEM_KINDS,
  certificateTypeLabel,
  compareItemToCertificate,
  labShortName,
  normalizeCertificateNumberInput,
  readStoredSubject,
  safeVerificationUrl,
  type CertificateStatus,
  type ComparisonRow,
} from "@/lib/gemlabContract";
import {
  createLinkIfAbsent,
  labOf,
  refreshFailureMessage,
  refreshBusiness,
  refreshItem,
  storeSubmissionNews,
  submissionSnapshot,
} from "@/lib/gemlabSync";
import { certificateStanding, isStandingValid, whyItemCannotBeRequested } from "@/lib/gemlabViews";
import { GEMLAB_MOVEMENT_SOURCE, connectedLabHolding } from "@/lib/gemlabCustody";
import { recordMovement } from "@/lib/stockMovements";
import { CustodyError, assertNotFuture, parseDay, text, toActionError, type ActionResult } from "@/lib/custodyJobs";
import { missingFromCertificate } from "@/lib/gemDetails";
import { initiateEdit } from "@/lib/editRequests";

/**
 * Server actions behind the "Lab certificates" card and the Certification
 * page. Authorization for every one of them, decided here and not in the
 * UI that calls them:
 *
 *   look up / link / unlink a certificate   inventory managers (Owner,
 *   send / cancel a certification request   Admin, Manager, Sales) — and
 *   confirm the stone is back               (same people)
 *   refresh one item from the lab           only for an item in their own
 *                                           branch unless company-wide
 *                                           (canChangeItemCertification)
 *   refresh everything                      Owner / Admin
 *                                           (canRefreshAllCertification)
 *
 * and for every one of them the item / certificate / request is loaded
 * with the caller's businessId in the query, so an id from another
 * business is simply "not found" → Forbidden.
 *
 * Convention (see the note on previewBulkCreateInventory in
 * inventory/actions.ts): anything the person can fix comes back as
 * `{ ok: false, error }`, because Next.js redacts thrown messages in
 * production; "Forbidden" is thrown, since the UI never offers those paths.
 */

export type ActionFailure = { ok: false; error: string };
export type ActionDone = { ok: true; message: string };

const FAILURE_COPY = {
  notReady: "No lab is connected for this business yet.",
  keyRejected: "The lab no longer accepts this business's key — an Owner needs to reconnect it in Settings.",
  labGone: "The lab this went to is no longer connected — an Owner can connect it again in Settings.",
  noLookup: "This key can't look up certificates — ask the lab for a new key with certificate access.",
  noRequests: "This key can't send certification requests — ask the lab for a new key with request access.",
  busy: "The lab is busy right now — try again in a minute.",
  unreachable: "Couldn't reach the lab — try again in a moment.",
  unreadable: "The lab's answer couldn't be read — try again, and tell the Owner if it keeps happening.",
} as const;

async function requireItemForChange(itemId: string): Promise<{ session: SessionPayload; item: InventoryItem }> {
  const session = await requireSessionOrRedirect();
  const item = typeof itemId === "string" ? await db.inventoryItem.findFirst({ where: { id: itemId, businessId: session.businessId } }) : null;
  // Same answer whether the item doesn't exist, belongs to another business,
  // or is simply out of this person's reach — nothing to learn from probing.
  if (!item || !canChangeItemCertification(session, item)) throw new Error("Forbidden");
  return { session, item };
}

/** Turns a failed lab call into a sentence for staff, and reacts to the two failures that say something about the key itself. */
async function explainFailure(integration: GemLabIntegration, err: unknown, lacking: string): Promise<ActionFailure> {
  if (!(err instanceof GemLabApiError)) throw err;
  switch (err.kind) {
    case "unauthorized":
      await markGemLabKeyRejected(integration);
      return { ok: false, error: FAILURE_COPY.keyRejected };
    case "forbidden":
      // What we believed about this key's access is out of date — re-read it so the card stops offering this.
      await refreshGemLabAccess(integration, { ...INTERACTIVE, retries: 0 }).catch(() => {});
      return { ok: false, error: lacking };
    case "rate_limited":
      return { ok: false, error: FAILURE_COPY.busy };
    case "not_configured":
      return { ok: false, error: FAILURE_COPY.notReady };
    case "malformed":
      return { ok: false, error: FAILURE_COPY.unreadable };
    default:
      return { ok: false, error: FAILURE_COPY.unreachable };
  }
}

function itemLabel(item: Pick<InventoryItem, "sku" | "name">) {
  return `${item.sku} — ${item.name}`;
}

/* ------------------------------------------------------------------ */
/* Link an existing certificate                                         */
/* ------------------------------------------------------------------ */

export type CertificatePreview = {
  certificateNumber: string;
  typeLabel: string;
  status: CertificateStatus;
  statusLabel: string;
  issuedOn: string | null;
  laboratoryName: string;
  hasVerifyLink: boolean;
  comparison: ComparisonRow[];
  differences: number;
  /** Why this certificate can't be linked, when it can't — the preview is still shown so staff see what the lab says. */
  blocked: string | null;
};

type Lookup =
  | { ok: true; integration: GemLabIntegration; certificate: Awaited<ReturnType<typeof getCertificate>>; blocked: string | null }
  | ActionFailure;

type LabAnswer =
  | { found: true; integration: GemLabIntegration; certificate: Awaited<ReturnType<typeof getCertificate>> }
  | { found: false; laboratoryName: string; error: string | null };

async function askLabFor(lab: GemLabIntegration, number: string): Promise<LabAnswer> {
  const laboratoryName = lab.laboratoryName || "The lab";
  try {
    const identified = await identifyLab(lab, INTERACTIVE);
    if (!identified.ok) throw new GemLabApiError(identified.kind, null);
    const { integration } = identified;
    return { found: true, integration, certificate: await getCertificate(apiKeyOf(integration), number, INTERACTIVE) };
  } catch (err) {
    if (err instanceof GemLabApiError && err.kind === "not_found") return { found: false, laboratoryName, error: null };
    return { found: false, laboratoryName, error: (await explainFailure(lab, err, FAILURE_COPY.noLookup)).error };
  }
}

async function lookup(session: SessionPayload, item: InventoryItem, rawNumber: unknown): Promise<Lookup> {
  const number = typeof rawNumber === "string" ? normalizeCertificateNumberInput(rawNumber) : null;
  if (!number) {
    return { ok: false, error: "That doesn't look like a certificate number — type it exactly as printed on the certificate, e.g. GRL-2026-000005." };
  }

  // Certificate numbers are unique across every lab on the platform, so
  // nobody has to say which lab a certificate is from: ask all of them.
  const labs = await connectedLabs(session.businessId);
  const access = combineGemLabAccess(toConnectedLabs(labs));
  if (access.state === "not_connected" || access.state === "not_configured") return { ok: false, error: FAILURE_COPY.notReady };
  if (access.state === "needs_attention") return { ok: false, error: FAILURE_COPY.keyRejected };
  const able = labs.filter((lab) => describeGemLabAccess(lab).canLookupCertificates);
  if (able.length === 0) return { ok: false, error: FAILURE_COPY.noLookup };

  const answers = await Promise.all(able.map((lab) => askLabFor(lab, number)));
  const found = answers.find((answer) => answer.found);
  if (!found?.found) {
    // "No lab has it" is only true if every lab actually answered.
    const failure = answers.find((answer) => !answer.found && answer.error);
    if (failure && !failure.found && failure.error) {
      return labs.length > 1 ? { ok: false, error: `${failure.laboratoryName}: ${failure.error}` } : { ok: false, error: failure.error };
    }
    return {
      ok: false,
      error: `${labs.length > 1 ? "None of your labs has a" : "The lab has no"} certificate numbered ${number}. Check the number printed on the certificate and try again.`,
    };
  }
  const { integration, certificate } = found;

  // One certificate, one item (per business). Checked against the lab's own
  // spelling of the number, case-insensitively.
  const existing = await db.gemLabCertificateLink.findFirst({
    where: { businessId: session.businessId, certificateNumber: { equals: certificate.certificateNumber, mode: "insensitive" } },
    include: { inventoryItem: { select: { id: true, sku: true, name: true } } },
  });
  let blocked: string | null = null;
  if (existing) {
    blocked =
      existing.inventoryItemId === item.id
        ? "This certificate is already linked to this item."
        : `This certificate is already linked to another item (${itemLabel(existing.inventoryItem)}). Unlink it there first if it belongs here.`;
  } else if (certificate.status === "REVOKED") {
    blocked = "The lab has revoked this certificate, so it can't be linked to an item.";
  }
  return { ok: true, integration, certificate, blocked };
}

/** Step 1 of linking: ask the lab about a number and show its facts next to the item's, so staff can confirm it's the same stone. Stores nothing. */
export async function lookUpGrlCertificate(
  itemId: string,
  certificateNumber: string,
): Promise<{ ok: true; preview: CertificatePreview } | ActionFailure> {
  const { session, item } = await requireItemForChange(itemId);
  const found = await lookup(session, item, certificateNumber);
  if (!found.ok) return found;

  const { certificate } = found;
  const comparison = compareItemToCertificate(
    item,
    certificate.subject,
  );
  return {
    ok: true,
    preview: {
      certificateNumber: certificate.certificateNumber,
      typeLabel: certificateTypeLabel(certificate.type),
      status: certificate.status,
      statusLabel: CERTIFICATE_STATUS_LABELS[certificate.status],
      issuedOn: certificate.issuedAt ? formatDate(certificate.issuedAt) : null,
      laboratoryName: certificate.laboratoryName || found.integration.laboratoryName || DEFAULT_LABORATORY_NAME,
      hasVerifyLink: Boolean(
        safeVerificationUrl(certificate.verificationUrlRaw, {
          apiBaseUrl: process.env.GEMLAB_API_BASE_URL,
          extraHosts: process.env.GEMLAB_VERIFY_HOSTS,
          allowLocalHttp: process.env.NODE_ENV !== "production",
        }),
      ),
      comparison,
      differences: comparison.filter((row) => row.verdict === "differs").length,
      blocked: found.blocked,
    },
  };
}

/**
 * Step 2: link it. Takes only the number — the facts are fetched from the
 * lab again here, never accepted from the browser, so what gets stored is
 * what the lab says and not what a form field says.
 */
export async function linkGrlCertificate(itemId: string, certificateNumber: string): Promise<ActionDone | ActionFailure> {
  const { session, item } = await requireItemForChange(itemId);
  const found = await lookup(session, item, certificateNumber);
  if (!found.ok) return found;
  if (found.blocked) return { ok: false, error: found.blocked };

  const created = await createLinkIfAbsent(session.businessId, item.id, found.certificate, labOf(found.integration), new Date(), {
    linkedByStaffId: session.staffId,
    submissionId: null,
  });
  if (!created) return { ok: false, error: "This certificate has just been linked by someone else — refresh the page to see where." };

  await logActivity(session, {
    action: "Linked lab certificate",
    entityType: "INVENTORY",
    entityId: item.id,
    entityLabel: itemLabel(item),
    summary: `Linked ${labShortName(created.laboratoryName)} certificate ${created.certificateNumber} to ${itemLabel(item)}`,
    metadata: { certificateNumber: created.certificateNumber, certificateStatus: created.status },
  });
  revalidateCertification(item.id);
  return { ok: true, message: `Certificate ${created.certificateNumber} is now linked to this item.` };
}

/**
 * Copies the lab's colour, origin, treatment, measurements and shape into the item's EMPTY boxes.
 * One way only: nothing here can change what the lab certified. It is an ordinary edit of the
 * item, so it needs the same approval as typing the words in would.
 */
export async function fillItemFromCertificate(linkId: string): Promise<ActionDone | ActionFailure> {
  const session = await requireSessionOrRedirect();
  const link =
    typeof linkId === "string"
      ? await db.gemLabCertificateLink.findFirst({ where: { id: linkId, businessId: session.businessId }, include: { inventoryItem: true } })
      : null;
  if (!link || !canChangeItemCertification(session, link.inventoryItem)) throw new Error("Forbidden");
  if (!isStandingValid(certificateStanding(link))) return { ok: false, error: "This certificate isn't valid any more, so its details can't be copied." };
  const item = link.inventoryItem;
  const details = missingFromCertificate(item, readStoredSubject(link.subject));
  if (Object.keys(details).length === 0) return { ok: false, error: "There is nothing left to fill in from this certificate." };
  const waiting = await db.editRequest.findFirst({ where: { businessId: session.businessId, entityType: "INVENTORY", entityId: item.id, status: "PENDING" }, select: { id: true } });
  if (waiting) return { ok: false, error: "Another change to this item is waiting for approval. Finish that one first." };

  const { status } = await initiateEdit(session, "INVENTORY", item.id, `${item.sku} — ${item.name}`, `Details from certificate ${link.certificateNumber}: ${Object.values(details).join("; ")}`, details);
  revalidateCertification(item.id);
  return { ok: true, message: status === "applied" ? `Details copied from certificate ${link.certificateNumber}.` : "Sent to the Owner for approval." };
}

export async function unlinkGrlCertificate(linkId: string): Promise<ActionDone | ActionFailure> {
  const session = await requireSessionOrRedirect();
  const link =
    typeof linkId === "string"
      ? await db.gemLabCertificateLink.findFirst({
          where: { id: linkId, businessId: session.businessId },
          include: { inventoryItem: true },
        })
      : null;
  if (!link || !canChangeItemCertification(session, link.inventoryItem)) throw new Error("Forbidden");

  await db.gemLabCertificateLink.deleteMany({ where: { id: link.id, businessId: session.businessId } });
  await logActivity(session, {
    action: "Unlinked lab certificate",
    entityType: "INVENTORY",
    entityId: link.inventoryItemId,
    entityLabel: itemLabel(link.inventoryItem),
    summary: `Unlinked ${labShortName(link.laboratoryName)} certificate ${link.certificateNumber} from ${itemLabel(link.inventoryItem)}`,
    metadata: { certificateNumber: link.certificateNumber, certificateStatus: link.status },
  });
  revalidateCertification(link.inventoryItemId);
  return { ok: true, message: `Certificate ${link.certificateNumber} is no longer linked to this item.` };
}

/* ------------------------------------------------------------------ */
/* Send an item to the lab                                              */
/* ------------------------------------------------------------------ */

const requestSchema = z.object({
  /** Which connected lab — only sent when there is more than one to choose from. */
  connectionId: z.string().max(100).optional(),
  certificateType: z.enum(CERTIFICATE_TYPES),
  itemKind: z.enum(ITEM_KINDS),
  description: z.string().trim().min(3, "Describe the item in a few words.").max(500, "Keep the description under 500 characters."),
  notes: z.string().trim().max(1000, "Keep the notes under 1000 characters.").optional(),
});

/**
 * Creates the certification request at the lab.
 *
 * externalReference is the item's own id — not its SKU. Both are safe to
 * share (neither says anything about price, cost or customer), but the id
 * never changes, whereas a SKU can be edited (and then reused by another
 * item) while a request is still open; and the lab uses this value to
 * recognise a repeated call for the same item (it returns the open request
 * instead of creating a second one), which only works if it is stable. The
 * SKU still reaches the lab — it is in the description, which is what lab
 * staff read to match the parcel in front of them.
 */
export async function requestGrlCertification(itemId: string, formData: FormData): Promise<ActionDone | ActionFailure> {
  const { session, item } = await requireItemForChange(itemId);

  const parsed = requestSchema.safeParse({
    certificateType: formData.get("certificateType"),
    itemKind: formData.get("itemKind"),
    description: formData.get("description") ?? "",
    notes: formData.get("notes") ?? undefined,
    connectionId: formData.get("connectionId") || undefined,
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };

  const cannot = whyItemCannotBeRequested(item.status);
  if (cannot) return { ok: false, error: cannot };

  // Chosen from this business's own connections, so another business's id is simply not in the list.
  const labs = await connectedLabs(session.businessId);
  if (labs.length === 0) return { ok: false, error: FAILURE_COPY.notReady };
  const chosen = parsed.data.connectionId ? labs.find((lab) => lab.id === parsed.data.connectionId) : labs.length === 1 ? labs[0] : undefined;
  if (!chosen) return { ok: false, error: "Choose which lab the stone is going to." };
  const access = describeGemLabAccess(chosen);
  if (access.state === "not_connected" || access.state === "not_configured") return { ok: false, error: FAILURE_COPY.notReady };
  if (access.state === "needs_attention") return { ok: false, error: FAILURE_COPY.keyRejected };
  if (!access.canSendRequests) return { ok: false, error: FAILURE_COPY.noRequests };

  const open = await db.gemLabSubmission.findFirst({
    where: { businessId: session.businessId, inventoryItemId: item.id, status: { in: ["REQUESTED", "RECEIVED"] } },
  });
  if (open) return { ok: false, error: "There's already an open request for this item — cancel it first if you need to send a different one." };

  const notes = parsed.data.notes || null;
  let integration = chosen;
  let remote;
  try {
    const identified = await identifyLab(chosen, INTERACTIVE);
    if (!identified.ok) throw new GemLabApiError(identified.kind, null);
    integration = identified.integration;
    remote = await createSubmission(
      apiKeyOf(integration),
      {
        externalReference: item.id,
        itemKind: parsed.data.itemKind,
        requestedCertificateType: parsed.data.certificateType,
        description: parsed.data.description,
        declared: {
          species: null,
          variety: item.gemstoneType?.slice(0, 200) ?? null,
          weightCarats: item.caratWeight !== null ? String(item.caratWeight) : null,
          color: item.color,
          shape: item.cut?.slice(0, 200) ?? null,
        },
        notes,
      },
      INTERACTIVE,
    );
  } catch (err) {
    if (err instanceof GemLabApiError && err.kind === "invalid") {
      return { ok: false, error: "The lab didn't accept this request as written — shorten the description or notes and try again." };
    }
    return explainFailure(integration, err, FAILURE_COPY.noRequests);
  }

  const now = new Date();
  const lab = labOf(integration);
  const laboratoryName = lab.laboratoryName || DEFAULT_LABORATORY_NAME;
  const details = {
    externalReference: remote.externalReference,
    itemKind: remote.itemKind,
    requestedCertificateType: remote.requestedCertificateType,
    description: remote.description,
    notes: remote.notes,
    ...submissionSnapshot(remote, now),
  };
  try {
    await db.gemLabSubmission.upsert({
      where: { businessId_gemlabSubmissionId: { businessId: session.businessId, gemlabSubmissionId: remote.id } },
      create: {
        businessId: session.businessId,
        inventoryItemId: item.id,
        gemlabSubmissionId: remote.id,
        laboratoryId: lab.laboratoryId,
        laboratoryName,
        requestedByStaffId: session.staffId,
        ...details,
      },
      // The lab handed back a request we already hold (a double click, or a
      // retry after a timeout): refresh our copy, never re-point it.
      update: details,
    });
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    // Two clicks raced to create the same row; the other one won — that's the request we wanted.
  }

  await logActivity(session, {
    action: "Requested certification",
    entityType: "INVENTORY",
    entityId: item.id,
    entityLabel: itemLabel(item),
    summary: `Sent ${itemLabel(item)} to ${labShortName(laboratoryName)} for ${certificateTypeLabel(remote.requestedCertificateType).toLowerCase()}`,
    metadata: { certificateType: remote.requestedCertificateType, laboratoryName },
  });
  revalidateCertification(item.id);
  return { ok: true, message: "Request sent. Deliver the stone to the lab — its status will update here once the lab receives it." };
}

export async function cancelGrlCertificationRequest(requestId: string): Promise<ActionDone | ActionFailure> {
  const session = await requireSessionOrRedirect();
  const row =
    typeof requestId === "string"
      ? await db.gemLabSubmission.findFirst({ where: { id: requestId, businessId: session.businessId }, include: { inventoryItem: true } })
      : null;
  if (!row || !canChangeItemCertification(session, row.inventoryItem)) throw new Error("Forbidden");
  if (row.status !== "REQUESTED") {
    return { ok: false, error: "This request can no longer be cancelled here — the lab has already picked it up. Contact the lab instead." };
  }

  // The lab it was sent to — never just "a" connected lab.
  const labs = await connectedLabs(session.businessId);
  if (labs.length === 0) return { ok: false, error: FAILURE_COPY.notReady };
  const integration = labs.find((lab) => lab.laboratoryId !== null && lab.laboratoryId === row.laboratoryId);
  if (!integration) return { ok: false, error: FAILURE_COPY.labGone };
  const access = describeGemLabAccess(integration);
  if (access.state === "not_connected" || access.state === "not_configured") return { ok: false, error: FAILURE_COPY.notReady };
  if (access.state === "needs_attention") return { ok: false, error: FAILURE_COPY.keyRejected };

  const apiKey = apiKeyOf(integration);
  let remote;
  try {
    remote = await cancelSubmission(apiKey, row.gemlabSubmissionId, INTERACTIVE);
  } catch (err) {
    if (err instanceof GemLabApiError && err.kind === "conflict") {
      // The lab moved it on while our copy still said "requested" — bring our copy up to date and say so.
      const current = await getSubmission(apiKey, row.gemlabSubmissionId, INTERACTIVE).catch(() => null);
      if (current) {
        await storeSubmissionNews(row, current, new Date());
        revalidateCertification(row.inventoryItemId);
      }
      return { ok: false, error: "The lab has already received this item, so the request can't be cancelled here. Contact the lab instead." };
    }
    if (err instanceof GemLabApiError && err.kind === "not_found") {
      return { ok: false, error: "The lab no longer has this request — refresh to see its latest status." };
    }
    return explainFailure(integration, err, FAILURE_COPY.noRequests);
  }

  await db.gemLabSubmission.updateMany({
    where: { id: row.id, businessId: session.businessId },
    data: submissionSnapshot(remote, new Date()),
  });
  await logActivity(session, {
    action: "Cancelled certification request",
    entityType: "INVENTORY",
    entityId: row.inventoryItemId,
    entityLabel: itemLabel(row.inventoryItem),
    summary: `Cancelled the ${labShortName(row.laboratoryName)} certification request for ${itemLabel(row.inventoryItem)}`,
  });
  revalidateCertification(row.inventoryItemId);
  return { ok: true, message: "Request cancelled." };
}

/* ------------------------------------------------------------------ */
/* Refresh                                                              */
/* ------------------------------------------------------------------ */

/** "Refresh" on one item: re-checks its linked certificates and open requests against the lab. */
export async function refreshGrlForItem(itemId: string): Promise<ActionDone | ActionFailure> {
  const { session, item } = await requireItemForChange(itemId);
  const result = await refreshItem(session.businessId, item.id, INTERACTIVE);
  revalidateCertification(item.id);
  if (!result.ok) return { ok: false, error: refreshFailureMessage(result) };

  const linked = result.requests.certificatesLinked + result.certificates.replacementsLinked;
  const changed = result.certificates.changed + result.certificates.missing + result.requests.changed;
  return {
    ok: true,
    message:
      linked > 0
        ? `Checked with the lab — ${linked} new certificate${linked === 1 ? "" : "s"} linked.`
        : changed > 0
          ? "Checked with the lab — the status has changed."
          : "Checked with the lab — nothing has changed.",
  };
}

const REFRESH_ALL_COOLDOWN_MS = 30_000;

/** "Refresh all" on the Certification page — the same job the scheduled refresh does, for this one business, now. */
export async function refreshAllGrlCertification(): Promise<ActionDone | ActionFailure> {
  const session = await requireSessionOrRedirect();
  if (!canRefreshAllCertification(session.roles)) throw new Error("Forbidden");

  const labs = await connectedLabs(session.businessId);
  if (labs.length === 0) return { ok: false, error: FAILURE_COPY.notReady };
  if (labs.every((lab) => lab.lastRefreshAt && Date.now() - lab.lastRefreshAt.getTime() < REFRESH_ALL_COOLDOWN_MS)) {
    return { ok: true, message: "Everything was checked with the lab a moment ago." };
  }

  // A person is waiting, so fail faster than the scheduled run would — but
  // still allow a couple of retries, since this can be several calls.
  const result = await refreshBusiness(session.businessId, { timeoutMs: 10_000, retries: 2, maxBackoffMs: 3_000 });
  revalidatePath("/certification");
  revalidatePath("/inventory");
  if (!result.ok) return { ok: false, error: refreshFailureMessage(result) };

  const { certificates, requests } = result;
  const linked = requests.certificatesLinked + certificates.replacementsLinked;
  const parts = [
    `${certificates.checked} certificate${certificates.checked === 1 ? "" : "s"} checked`,
    certificates.noLongerValid + certificates.missing > 0 ? `${certificates.noLongerValid + certificates.missing} no longer valid` : null,
    requests.changed > 0 ? `${requests.changed} request${requests.changed === 1 ? "" : "s"} updated` : null,
    linked > 0 ? `${linked} new certificate${linked === 1 ? "" : "s"} linked` : null,
  ].filter(Boolean);
  return { ok: true, message: `Checked with the lab — ${parts.join(", ")}.` };
}

function revalidateCertification(itemId: string) {
  revalidatePath(`/inventory/${itemId}`);
  revalidatePath("/inventory");
  revalidatePath("/certification");
}

/**
 * "Stone is back": someone in the shop has the stone in their hand again.
 * Nothing is asked of the lab — this records a fact about our own stock, so
 * it works when the lab is offline or no longer connected.
 */
export async function receiveStoneFromConnectedLab(itemId: string, formData: FormData): Promise<ActionResult> {
  const { session, item } = await requireItemForChange(itemId);
  try {
    const holding = await connectedLabHolding(item);
    if (!holding) throw new CustodyError("This stone isn't at a connected lab any more — refresh the page.");
    const { request, labName, sampleNumber } = holding;
    const returnedAt = parseDay(formData.get("returnedAt"), "date back", { required: true })!;
    assertNotFuture(returnedAt, "date back");
    const note = text(formData.get("note"));
    const certified = request.status === "CERTIFIED";
    const numbers = request.certificateNumbers;

    await db.$transaction(async (tx) => {
      const moved = await tx.inventoryItem.updateMany({ where: { id: item.id, businessId: session.businessId, status: "AT_LAB" }, data: { status: "IN_STOCK" } });
      if (moved.count !== 1) throw new CustodyError("Someone else just recorded this stone as back — refresh the page.");
      await recordMovement(tx, {
        itemId: item.id,
        type: certified ? "BACK_FROM_LAB" : "LAB_CANCELLED",
        occurredAt: returnedAt,
        holder: { type: "SHOP", branchId: item.branchId },
        quantity: 1,
        source: { type: GEMLAB_MOVEMENT_SOURCE, id: request.id, ref: sampleNumber },
        note:
          [certified && numbers.length ? `Certificate no. ${numbers.join(", ")}` : certified ? null : "Returned without a certificate", note]
            .filter(Boolean)
            .join(" — ") || null,
        staffId: session.staffId,
      });
    });

    await logActivity(session, {
      action: "Received stone back from lab",
      entityType: "INVENTORY",
      entityId: item.id,
      entityLabel: itemLabel(item),
      summary: `${itemLabel(item)} is back from ${labName}`,
    });
    revalidateCertification(item.id);
    revalidatePath("/inventory/where");
    revalidatePath("/dashboard");
    return { ok: true, message: `${item.sku} is back in stock.` };
  } catch (err) {
    return toActionError(err);
  }
}
