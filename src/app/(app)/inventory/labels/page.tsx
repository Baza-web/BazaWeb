import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageLabelTemplates, canViewSellingPrice } from "@/lib/rbac";
import { buildLabelItems, getLabelTemplates } from "@/lib/itemQr";
import { buildQRSymbol, qrScanUrl } from "@/lib/qr";
import { formatMoney } from "@/lib/utils";
import { LabelDesigner } from "@/components/labels/LabelDesigner";
import { ArrowLeft, GearSix } from "@/components/icons";

/** The inventory list shows at most this many rows, so it is also the most one "select all" can send here. */
const MAX_ITEMS = 200;

/**
 * Label designer + print. Open to every signed-in role, on purpose: it
 * shows nothing an inventory item's own page doesn't already show that
 * role (inventory is visible company-wide to all staff — see
 * inventory/page.tsx), and printing a sticker for a stone you can see is a
 * floor task, not a management one. What IS tiered:
 *  - items come from a tenant-scoped query, so an id from another business
 *    simply isn't found;
 *  - selling prices are only sent to the browser for roles that may see
 *    them (canViewSellingPrice) — a role that can't see a price can't print it;
 *  - saving/deleting templates is Owner/Admin/Manager (enforced again in
 *    actions.ts); everyone else can still print any one-off size.
 * The plan gate is in layout.tsx.
 */
export default async function InventoryLabelsPage({
  searchParams,
}: {
  searchParams: Promise<{ ids?: string; template?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  const { ids: idsParam, template } = await searchParams;

  const ids = Array.from(new Set((idsParam ?? "").split(",").map((s) => s.trim()).filter(Boolean))).slice(0, MAX_ITEMS);
  const includePrice = canViewSellingPrice(session.roles);

  const [rows, templates, business] = await Promise.all([
    ids.length
      ? db.inventoryItem.findMany({
          where: { id: { in: ids } },
          select: { id: true, sku: true, name: true, gemstoneType: true, caratWeight: true, color: true, origin: true, treatment: true, metalType: true, metalPurity: true, sellingPrice: true, priceCurrency: true, sellingPriceCurrency: true },
        })
      : Promise.resolve([]),
    getLabelTemplates(),
    db.business.findUnique({ where: { id: session.businessId }, select: { name: true } }),
  ]);

  // Keep the order the items were ticked/listed in, not the database's.
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ordered = ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
  const items = await buildLabelItems(ordered, session.staffId, includePrice, session.currency);

  // A stand-in for designing a size with nothing selected. Its QR encodes a
  // made-up code of the real length, so it has the same number of squares
  // (and therefore the same scannability warnings) as a real label will.
  const sampleUrl = await qrScanUrl("SAMPLE23");
  const sample = {
    sku: "SAMPLE-001",
    name: "Ceylon Blue Sapphire",
    gemstoneType: "Blue Sapphire",
    gemDetails: "Royal blue · Sri Lanka · Unheated",
    caratText: "2.35 ct",
    metalText: "Gold 18K",
    priceText: includePrice ? formatMoney(125000, session.currency) : null,
    url: sampleUrl,
    qr: buildQRSymbol(sampleUrl),
  };

  const canManage = canManageLabelTemplates(session.roles);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div>
          <Link href="/inventory" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
            <ArrowLeft size={14} aria-hidden="true" />
            Inventory
          </Link>
          <h1 className="page-title mt-1">Print labels</h1>
          <p className="mt-1 max-w-2xl text-sm text-stone-600">
            Each label carries the item&apos;s own QR code. Scanning it opens that item&apos;s public page. Enter your sticker&apos;s
            real size, check the preview, then print.
          </p>
        </div>
        {canManage && (
          <Link href="/inventory/labels/templates" className="btn-secondary">
            <GearSix size={16} aria-hidden="true" />
            Templates &amp; settings
          </Link>
        )}
      </div>

      <LabelDesigner
        items={items}
        sample={sample}
        templates={templates}
        initialTemplateId={template ?? null}
        businessName={business?.name ?? session.businessName}
        canManage={canManage}
        priceAvailable={includePrice}
        missingCount={ids.length - items.length}
      />
    </div>
  );
}
