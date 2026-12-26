import "server-only";
import type { GemLabCertificateLink, GemLabIntegration, GemLabSubmission, ItemCategory, ItemStatus, Prisma } from "@prisma/client";
import { db } from "./db";
import type { SessionPayload } from "./auth";
import { canChangeItemCertification, canManageIntegrations } from "./rbac";
import { formatDate, formatDateTime } from "./utils";
import { combineGemLabAccess, connectedLabs, toConnectedLabs, type GemLabAccess } from "./gemlab";
import { refreshFailureMessage, type RefreshFailure } from "./gemlabSync";
import {
  CERTIFICATE_TYPES,
  OPEN_SUBMISSION_STATUSES,
  VALID_CERTIFICATE_STATUSES,
  certificateTypeLabel,
  isRenderableVerificationUrl,
  labShortName,
  readStoredSubject,
  type CertificateStatus,
  type CertificateType,
  type ItemKind,
  type SubmissionStatus,
} from "./gemlabContract";
import { GEM_DETAIL_FIELDS, missingFromCertificate, type GemDetails } from "@/lib/gemDetails";

/**
 * Read models for everything that DISPLAYS GRL certification inside the
 * logged-in app — the item card, the Certification page, the inventory
 * list, the invoice. All of it is built from the ERP's own stored rows;
 * nothing in this file calls the lab. (The public storefront/marketplace
 * have their own, deliberately narrower, reader: gemlabPublic.ts.)
 *
 * Dates are formatted here, on the server, so the client component never
 * re-formats them in the browser's own locale/time zone (a hydration
 * mismatch waiting to happen).
 */

/** How a stored certificate should be presented — one value the badge, the list filter and the warnings all key off. */
export type CertificateStanding = "valid" | "amended" | "replaced" | "revoked" | "missing";

export function certificateStanding(link: Pick<GemLabCertificateLink, "status" | "missingAtLabSince">): CertificateStanding {
  if (link.missingAtLabSince) return "missing";
  switch (link.status) {
    case "ISSUED":
      return "valid";
    case "AMENDED":
      return "amended";
    case "SUPERSEDED":
      return "replaced";
    default:
      return "revoked";
  }
}

export const isStandingValid = (standing: CertificateStanding) => standing === "valid" || standing === "amended";

/** Prisma `where` fragments shared by the inventory list filter and the Certification page. */
export const VALID_LINK_WHERE = {
  status: { in: [...VALID_CERTIFICATE_STATUSES] as CertificateStatus[] },
  missingAtLabSince: null,
};
export const ATTENTION_LINK_WHERE = {
  OR: [{ status: { in: ["REVOKED", "SUPERSEDED"] as CertificateStatus[] } }, { missingAtLabSince: { not: null } }],
};
export const OPEN_REQUEST_WHERE = { status: { in: [...OPEN_SUBMISSION_STATUSES] as SubmissionStatus[] } };

/** The lab certificate filter on the inventory list (and its Excel export). */
export const ITEM_CERTIFICATION_FILTERS = [
  { value: "certified", label: "Lab certified" },
  { value: "requested", label: "Sent to a lab" },
  { value: "attention", label: "Certificate needs attention" },
  { value: "none", label: "No lab certificate" },
] as const;

export function itemCertificationWhere(filter: string | undefined): Prisma.InventoryItemWhereInput {
  switch (filter) {
    case "certified":
      return { gemLabCertificateLinks: { some: VALID_LINK_WHERE } };
    case "requested":
      return { gemLabSubmissions: { some: OPEN_REQUEST_WHERE } };
    case "attention":
      return { gemLabCertificateLinks: { some: ATTENTION_LINK_WHERE } };
    case "none":
      return { gemLabCertificateLinks: { none: {} } };
    default:
      return {};
  }
}

/** What to `include` on an inventory item so itemCertificationKinds() can label it. */
export const ITEM_CERTIFICATION_INCLUDE = {
  gemLabCertificateLinks: { select: { certificateNumber: true, status: true, missingAtLabSince: true } },
  gemLabSubmissions: { where: OPEN_REQUEST_WHERE, select: { id: true } },
} satisfies Prisma.InventoryItemInclude;

export type ItemCertificationKind = "certified" | "requested" | "attention";

/** The indicator(s) an inventory row shows — an item can be both certified and have a problem certificate. */
export function itemCertificationKinds(item: {
  gemLabCertificateLinks: Pick<GemLabCertificateLink, "status" | "missingAtLabSince">[];
  gemLabSubmissions: unknown[];
}): ItemCertificationKind[] {
  const kinds: ItemCertificationKind[] = [];
  const standings = item.gemLabCertificateLinks.map(certificateStanding);
  if (standings.some(isStandingValid)) kinds.push("certified");
  if (standings.some((standing) => !isStandingValid(standing))) kinds.push("attention");
  if (item.gemLabSubmissions.length > 0) kinds.push("requested");
  return kinds;
}

export type CertificateView = {
  id: string;
  certificateNumber: string;
  typeLabel: string;
  standing: CertificateStanding;
  issuedOn: string | null;
  supersededBy: string | null;
  laboratoryName: string;
  verificationUrl: string | null;
  facts: { label: string; value: string }[];
  lastChecked: string;
  linkedHow: string;
  /** Labels of the item's empty boxes this certificate can fill; empty when there is nothing to fill. */
  canFill: string[];
};

export type RequestView = {
  id: string;
  status: SubmissionStatus;
  typeLabel: string;
  description: string;
  notes: string | null;
  sampleNumber: string | null;
  rejectionReason: string | null;
  certificateNumbers: string[];
  requestedOn: string;
  requestedBy: string;
  laboratoryName: string;
  lastChecked: string;
};

const fillLabel = (key: string) => GEM_DETAIL_FIELDS.find((f) => f.key === key)?.label ?? "Shape / cut";

export function toCertificateView(
  link: GemLabCertificateLink & { linkedBy?: { name: string } | null },
  item?: RequestableItem,
): CertificateView {
  const subject = readStoredSubject(link.subject);
  const facts = [
    { label: "Stone", value: [subject.variety, subject.species].filter(Boolean).join(" · ") },
    { label: "Weight", value: subject.weightCarats ? `${subject.weightCarats} ct` : "" },
    { label: "Shape / cut", value: [subject.shape, subject.cut].filter(Boolean).join(" · ") },
    { label: "Colour", value: subject.color ?? "" },
    { label: "Measurements", value: subject.dimensionsMm ? `${subject.dimensionsMm} mm` : "" },
    { label: "Treatment", value: subject.treatment ?? "" },
    { label: "Origin", value: subject.origin ?? "" },
  ].filter((f) => f.value);

  return {
    id: link.id,
    certificateNumber: link.certificateNumber,
    typeLabel: certificateTypeLabel(link.type),
    standing: certificateStanding(link),
    issuedOn: link.issuedAt ? formatDate(link.issuedAt) : null,
    supersededBy: link.supersededByCertificateNumber,
    laboratoryName: link.laboratoryName,
    verificationUrl: isRenderableVerificationUrl(link.verificationUrl) ? link.verificationUrl : null,
    facts,
    lastChecked: formatDateTime(link.lastSyncedAt),
    linkedHow: link.linkedBy
      ? `Linked by ${link.linkedBy.name} on ${formatDate(link.linkedAt)}`
      : `Linked automatically on ${formatDate(link.linkedAt)}`,
    canFill: item && isStandingValid(certificateStanding(link)) ? Object.keys(missingFromCertificate(item, subject)).map(fillLabel) : [],
  };
}

export function toRequestView(row: GemLabSubmission & { requestedBy: { name: string } }): RequestView {
  return {
    id: row.id,
    status: row.status,
    typeLabel: certificateTypeLabel(row.requestedCertificateType),
    description: row.description,
    notes: row.notes,
    sampleNumber: row.sampleNumber,
    rejectionReason: row.rejectionReason,
    certificateNumbers: row.certificateNumbers,
    requestedOn: formatDate(row.createdAt),
    requestedBy: row.requestedBy.name,
    laboratoryName: row.laboratoryName,
    lastChecked: formatDateTime(row.lastSyncedAt),
  };
}

/** What a request's status means, in the words the brief for this feature asks for — never "submission", never a raw code. */
export function requestStatusText(request: Pick<RequestView, "status" | "sampleNumber" | "rejectionReason">): string {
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

/** Statuses an item can be in and still be sent to the lab — it has to be in the shop's own hands. */
const REQUESTABLE_ITEM_STATUSES: ItemStatus[] = ["IN_STOCK", "RESERVED", "IN_REPAIR"];

export function whyItemCannotBeRequested(status: ItemStatus): string | null {
  if (REQUESTABLE_ITEM_STATUSES.includes(status)) return null;
  const where: Partial<Record<ItemStatus, string>> = {
    SOLD: "This item has been sold",
    CONSIGNMENT: "This item is out on consignment",
    IN_TRANSIT: "This item is in transit between branches",
    WITH_CUTTER: "This item is with a cutter",
    AT_LAB: "This item is already at a lab",
    AT_BOOTH: "This item is at a show booth",
    RETURNED_TO_OWNER: "This item went back to its owner",
  };
  return `${where[status] ?? "This item isn't in stock"}, so it can't be sent to the lab from here.`;
}

type RequestableItem = {
  sku: string;
  name: string;
  category: ItemCategory;
  gemstoneType: string | null;
  caratWeight: number | null;
  cut: string | null;
} & GemDetails;

/** What the "Send to the lab" form starts out with — staff can change all of it before sending. */
export function requestDefaults(item: RequestableItem): { itemKind: ItemKind; certificateType: CertificateType; description: string } {
  const gem = (item.gemstoneType ?? "").toLowerCase();
  const certificateType: CertificateType = gem.includes("diamond")
    ? "DIAMOND_GRADING"
    : gem.includes("pearl")
      ? "PEARL_IDENTIFICATION"
      : "GEMSTONE_IDENTIFICATION";
  const stone = [item.caratWeight ? `${item.caratWeight} ct` : null, item.gemstoneType, item.cut].filter(Boolean).join(" ");
  const description = [stone, item.name, `SKU ${item.sku}`].filter(Boolean).join(" — ").slice(0, 500);
  return { itemKind: item.category === "LOOSE_STONE" ? "GEMSTONE" : "JEWELLERY", certificateType, description };
}

export type ItemCertificationView = {
  itemId: string;
  /** All the business's labs taken together. */
  access: GemLabAccess;
  /** The labs a stone can be sent to, for the picker (which only appears when there is a choice). */
  sendTo: { connectionId: string; name: string; shortName: string }[];
  /** Labs whose key stopped working while others still do. */
  pausedLabs: string[];
  /** More than one lab connected — then it is worth saying which lab a request went to. */
  severalLabs: boolean;
  /** Only an Owner can connect/reconnect — decides which hint a disconnected card shows. */
  viewerIsOwner: boolean;
  canChange: boolean;
  certificates: CertificateView[];
  requests: RequestView[];
  hasOpenRequest: boolean;
  cannotRequestReason: string | null;
  /** One line per lab the most recent scheduled refresh couldn't get an answer from. */
  staleNotices: string[];
  defaults: { itemKind: ItemKind; certificateType: CertificateType; description: string };
  certificateTypes: { value: CertificateType; label: string }[];
};

/** The lab is only named when there are several to tell apart. */
export function staleNoticesFor(
  integrations: Pick<GemLabIntegration, "lastRefreshError" | "lastRefreshErrorAt" | "laboratoryName" | "needsAttention">[],
): string[] {
  return integrations.flatMap((i) => {
    if (i.needsAttention || !i.lastRefreshError || !i.lastRefreshErrorAt) return [];
    const message = refreshFailureMessage({
      reason: i.lastRefreshError as RefreshFailure,
      laboratoryName: integrations.length > 1 ? (i.laboratoryName ?? undefined) : undefined,
    });
    return [`${message} (last tried ${formatDateTime(i.lastRefreshErrorAt)})`];
  });
}

/**
 * Everything the "Lab certificates" card on an inventory item needs. The
 * caller has already loaded the item through the tenant-scoped client, and
 * every query here repeats the business explicitly anyway.
 */
export async function getItemCertificationView(
  session: SessionPayload,
  item: RequestableItem & { id: string; branchId: string; status: ItemStatus },
): Promise<ItemCertificationView> {
  const businessId = session.businessId;
  const [integrations, links, requests] = await Promise.all([
    connectedLabs(businessId),
    db.gemLabCertificateLink.findMany({
      // Those put on by their QR have their own card (src/lib/papers.ts).
      where: { businessId, inventoryItemId: item.id, publicCheck: false },
      include: { linkedBy: { select: { name: true } } },
      orderBy: { linkedAt: "desc" },
    }),
    db.gemLabSubmission.findMany({
      where: { businessId, inventoryItemId: item.id },
      include: { requestedBy: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ]);

  // Valid certificates first, then the ones that need a look.
  const certificates = links
    .map((link) => toCertificateView(link, item))
    .sort((a, b) => Number(isStandingValid(b.standing)) - Number(isStandingValid(a.standing)));
  const hasOpenRequest = requests.some((r) => OPEN_SUBMISSION_STATUSES.includes(r.status));

  const labs = toConnectedLabs(integrations);
  const access = combineGemLabAccess(labs);
  return {
    itemId: item.id,
    access,
    sendTo: labs
      .filter((lab) => lab.access.state === "ready" && lab.access.canSendRequests)
      .map((lab) => ({ connectionId: lab.connectionId, name: lab.name, shortName: labShortName(lab.name) })),
    pausedLabs: access.state === "ready" ? labs.filter((lab) => lab.access.state === "needs_attention").map((lab) => lab.name) : [],
    severalLabs: labs.length > 1,
    viewerIsOwner: canManageIntegrations(session.roles),
    canChange: canChangeItemCertification(session, item),
    certificates,
    requests: requests.map(toRequestView),
    hasOpenRequest,
    cannotRequestReason: whyItemCannotBeRequested(item.status),
    staleNotices: staleNoticesFor(integrations),
    defaults: requestDefaults(item),
    certificateTypes: CERTIFICATE_TYPES.map((value) => ({ value, label: certificateTypeLabel(value) })),
  };
}

/**
 * Valid certificates for a set of items, for the sale invoice — number and
 * verify link only. Revoked, replaced and no-longer-listed certificates are
 * left off: an invoice shouldn't present one as a selling point.
 */
export async function validCertificatesByItem(
  businessId: string,
  itemIds: string[],
): Promise<Map<string, { certificateNumber: string; typeLabel: string; laboratoryName: string; verificationUrl: string | null }[]>> {
  const byItem = new Map<string, { certificateNumber: string; typeLabel: string; laboratoryName: string; verificationUrl: string | null }[]>();
  if (itemIds.length === 0) return byItem;
  const links = await db.gemLabCertificateLink.findMany({
    where: { businessId, inventoryItemId: { in: itemIds }, ...VALID_LINK_WHERE },
    orderBy: { issuedAt: "asc" },
  });
  for (const link of links) {
    const list = byItem.get(link.inventoryItemId) ?? [];
    list.push({
      certificateNumber: link.certificateNumber,
      typeLabel: certificateTypeLabel(link.type),
      laboratoryName: link.laboratoryName,
      verificationUrl: isRenderableVerificationUrl(link.verificationUrl) ? link.verificationUrl : null,
    });
    byItem.set(link.inventoryItemId, list);
  }
  return byItem;
}
