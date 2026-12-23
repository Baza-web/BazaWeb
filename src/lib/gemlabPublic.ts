import "server-only";
import { unscopedDb } from "./db";
import { VALID_CERTIFICATE_STATUSES, certificateTypeLabel, isRenderableVerificationUrl } from "./gemlabContract";

/**
 * The ONLY reader the public, logged-out pages (a business's /shop, the
 * cross-tenant marketplace) use for GRL certificates. It is deliberately
 * separate from gemlabViews.ts and deliberately narrow:
 *
 *  - it returns four things and nothing else — certificate number, lab
 *    name, certificate type, verify link. No gemmological details, no
 *    dates, no status text, nothing about requests;
 *  - it reads the ERP's stored copy. It never calls the lab: a public page
 *    view must not be able to spend the business's API quota, slow down
 *    because the lab is slow, or break because the lab is down;
 *  - it only returns a certificate that is currently valid (ISSUED or
 *    AMENDED), still listed by the lab, has a verify link that passed
 *    validation, AND was confirmed by the lab recently. That last rule is
 *    what keeps "never show a revoked certificate" true when refreshing
 *    stops for any reason (key removed or rejected, cron not running): an
 *    unconfirmed claim quietly expires instead of standing forever.
 *
 * Read with unscopedDb, because the answer must not change when the visitor
 * happens to carry some business's staff cookie: the caller passes the items it has
 * already resolved for the right business(es), each with its businessId,
 * and a certificate is only returned for an item when the link row belongs
 * to that same business.
 */
export const PUBLIC_MAX_AGE_DAYS = 7;

export type PublicCertificate = {
  certificateNumber: string;
  laboratoryName: string;
  typeLabel: string;
  verificationUrl: string;
};

export function publicFreshnessCutoff(now = new Date()): Date {
  return new Date(now.getTime() - PUBLIC_MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
}

export async function publicCertificatesForItems(
  items: { id: string; businessId: string }[],
): Promise<Map<string, PublicCertificate[]>> {
  const byItem = new Map<string, PublicCertificate[]>();
  if (items.length === 0) return byItem;
  const businessOf = new Map(items.map((item) => [item.id, item.businessId]));

  const links = await unscopedDb.gemLabCertificateLink.findMany({
    where: {
      inventoryItemId: { in: [...businessOf.keys()] },
      businessId: { in: [...new Set(businessOf.values())] },
      status: { in: [...VALID_CERTIFICATE_STATUSES] },
      missingAtLabSince: null,
      verificationUrl: { not: null },
      lastSyncedAt: { gte: publicFreshnessCutoff() },
    },
    select: {
      inventoryItemId: true,
      businessId: true,
      certificateNumber: true,
      laboratoryName: true,
      type: true,
      verificationUrl: true,
    },
    orderBy: { issuedAt: "asc" },
  });

  for (const link of links) {
    if (businessOf.get(link.inventoryItemId) !== link.businessId) continue;
    if (!isRenderableVerificationUrl(link.verificationUrl)) continue;
    const list = byItem.get(link.inventoryItemId) ?? [];
    list.push({
      certificateNumber: link.certificateNumber,
      laboratoryName: link.laboratoryName,
      typeLabel: certificateTypeLabel(link.type),
      verificationUrl: link.verificationUrl,
    });
    byItem.set(link.inventoryItemId, list);
  }
  return byItem;
}
