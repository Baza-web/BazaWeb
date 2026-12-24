import "server-only";
import { askingPrice, type CurrencyCode } from "./currency";
import { db } from "./db";
import { buildQRSymbol, generateQRCodeSlug, qrScanUrl } from "./qr";
import { hasPlanFeature } from "./planLimits";
import { requireCurrentBusinessId } from "./tenantContext";
import { formatMoney } from "./utils";
import { STARTER_TEMPLATES, type LabelItem, type LabelTemplateData } from "./labelLayout";
import { gemDetailLine } from "@/lib/gemDetails";

/**
 * Every inventory item has exactly one system-issued "label" QR code — the
 * one printed on its sticker/tag. It is an ordinary QRCode row (PRODUCT
 * target, same public /q/<code> page, same scan log) distinguished by
 * QRCode.inventoryItemId, whose unique index is what makes "exactly one per
 * item" a database guarantee rather than a convention (see the field's own
 * comment in prisma/schema.prisma).
 *
 * Unlike a manual QR Management code, a label code is permanently bound to
 * its item: it is never re-targeted, deactivated or deleted from the QR
 * Management screens (they filter it out and their actions refuse it),
 * because a sticker already on a stone can't be recalled.
 *
 * Plan gating: label printing and the item's QR card are part of the QR
 * module, so they follow the same `qr` plan feature as /qr (see
 * planLimits.ts) — hasItemLabelFeature() is that check under a name that
 * says what it is used for. The public page itself is never plan-gated: a
 * business that downgrades must not turn its already-printed stickers into
 * dead links.
 */
export async function hasItemLabelFeature() {
  return hasPlanFeature("qr");
}

/**
 * Returns each item's label code, creating any that don't exist yet. Called
 * right after an item is created, and lazily wherever a label code is first
 * needed (the item page, the label designer) so items that predate this
 * feature get theirs without waiting for the backfill script
 * (prisma/backfill-item-qr.ts does the same thing in bulk).
 *
 * `itemIds` must already be known to belong to the current business — every
 * caller gets them from a tenant-scoped `db.inventoryItem` read — and they
 * are re-read here anyway, so an id from another business simply produces
 * no code. Safe under concurrency: two requests racing to create the same
 * item's code both attempt an insert, the unique index lets exactly one
 * win (skipDuplicates swallows the other), and both then read the winner.
 */
export async function ensureItemLabelCodes(itemIds: string[], createdById: string): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const ids = Array.from(new Set(itemIds));
  if (ids.length === 0) return result;

  const businessId = await requireCurrentBusinessId();

  for (let attempt = 0; attempt < 4; attempt++) {
    const existing = await db.qRCode.findMany({
      where: { inventoryItemId: { in: ids } },
      select: { inventoryItemId: true, code: true },
    });
    for (const row of existing) if (row.inventoryItemId) result.set(row.inventoryItemId, row.code);

    const missingIds = ids.filter((id) => !result.has(id));
    if (missingIds.length === 0) break;

    const items = await db.inventoryItem.findMany({ where: { id: { in: missingIds } }, select: { id: true, sku: true } });
    if (items.length === 0) break;

    // A code collision (8 chars from a 32-symbol alphabet) is as good as
    // impossible, but skipDuplicates + the loop means one would just leave
    // that item for the next pass instead of failing the request.
    await db.qRCode.createMany({
      data: items.map((item) => ({
        code: generateQRCodeSlug(),
        label: `Item label · ${item.sku}`,
        targetType: "PRODUCT" as const,
        targetId: item.id,
        inventoryItemId: item.id,
        createdById,
        businessId,
      })),
      skipDuplicates: true,
    });
  }
  return result;
}

type LabelSourceItem = {
  id: string;
  sku: string;
  name: string;
  gemstoneType: string | null;
  caratWeight: number | null;
  color: string | null;
  origin: string | null;
  treatment: string | null;
  metalType: string | null;
  metalPurity: string | null;
  sellingPrice: number;
  priceCurrency: string | null;
  sellingPriceCurrency: number | null;
};

/**
 * Turns inventory rows into exactly what a label may print for THIS viewer.
 * `includePrice` must be canViewSellingPrice(session.roles): a role that
 * can't see selling prices in the app (Creative) can't get them onto a
 * sticker either — the price simply isn't sent to their browser.
 */
export async function buildLabelItems(items: LabelSourceItem[], createdById: string, includePrice: boolean, book: CurrencyCode): Promise<LabelItem[]> {
  const codes = await ensureItemLabelCodes(
    items.map((i) => i.id),
    createdById,
  );
  const labels: LabelItem[] = [];
  for (const item of items) {
    const price = askingPrice(item, book);
    const code = codes.get(item.id);
    if (!code) continue;
    const url = await qrScanUrl(code);
    labels.push({
      sku: item.sku,
      name: item.name,
      gemstoneType: item.gemstoneType,
      caratText: item.caratWeight ? `${item.caratWeight} ct` : null,
      gemDetails: gemDetailLine(item),
      metalText: [item.metalType, item.metalPurity].filter(Boolean).join(" ") || null,
      priceText: includePrice && price.amount > 0 ? formatMoney(price.amount, price.currency) : null,
      url,
      qr: buildQRSymbol(url),
    });
  }
  return labels;
}

const TEMPLATE_SELECT = {
  id: true,
  name: true,
  widthMm: true,
  heightMm: true,
  layout: true,
  qrSizeMm: true,
  paddingMm: true,
  fontSizePt: true,
  showBusinessName: true,
  showItemName: true,
  showSku: true,
  showGemstoneType: true,
  showGemDetails: true,
  showCaratWeight: true,
  showMetal: true,
  showPrice: true,
  twoPanel: true,
  panelWidthMm: true,
  panelGapMm: true,
} as const;

/**
 * This business's saved label templates, creating the starter set the first
 * time anyone asks. The claim on Business.labelTemplatesSeeded is a single
 * conditional UPDATE, so two simultaneous first visits can't both insert
 * the starters — and because it's a flag rather than "has no templates",
 * an Owner who deletes every starter doesn't get them back uninvited.
 * Seeding is a system action, not a user one, which is why it isn't behind
 * canManageLabelTemplates: a Sales user being first through the door must
 * still find sizes to print with.
 */
export async function getLabelTemplates(): Promise<LabelTemplateData[]> {
  const businessId = await requireCurrentBusinessId();
  const claimed = await db.business.updateMany({
    where: { id: businessId, labelTemplatesSeeded: false },
    data: { labelTemplatesSeeded: true },
  });
  if (claimed.count === 1) {
    await db.labelTemplate.createMany({
      data: STARTER_TEMPLATES.map((t, index) => ({ ...t, sortOrder: index, businessId })),
      skipDuplicates: true,
    });
  }
  return db.labelTemplate.findMany({ select: TEMPLATE_SELECT, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
}
