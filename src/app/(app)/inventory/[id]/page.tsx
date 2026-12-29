import { canRunShop } from "@/lib/myShop";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory, canViewCost, canViewSellingPrice, isCompanyWide } from "@/lib/rbac";
import { formatMoney, formatDateTime, formatDate } from "@/lib/utils";
import { FLOW_MANAGED_STATUSES, ITEM_STATUS_LABELS } from "@/lib/custodyLabels";
import { updateInventoryStatus, addInventoryDocuments, updateInventoryDriveLink, updateInventoryItem } from "../actions";
import { initiateTransfer } from "../transfers/actions";
import { FileText, Plus, GoogleDriveLogo } from "@/components/icons";
import { CancelRequestButton } from "@/components/CancelRequestButton";
import { withdrawEditRequest } from "../../edit-requests/actions";
import { PrintButton } from "@/components/PrintButton";
import { LockedOptionSelect } from "@/components/LockedOptionSelect";
import { Papers } from "@/components/certification/Papers";
import { GrlCertificateCard } from "@/components/certification/GrlCertificateCard";
import { getItemCertificationView } from "@/lib/gemlabViews";
import { ensureItemLabelCodes, hasItemLabelFeature } from "@/lib/itemQr";
import { buildQRSymbol, qrScanUrl } from "@/lib/qr";
import { QrCode } from "@/components/icons";
import { ItemVisibilityFields } from "@/components/ItemVisibilityFields";
import { canOpen } from "@/lib/tools";
import { ItemPhotos } from "@/components/ItemPhotos";
import { ItemStatusBadge } from "@/components/custody/MovementIcon";
import { ItemCustodyPanel } from "@/components/custody/ItemCustodyPanel";
import { askingPrice, dealerPrice } from "@/lib/currency";
import { itemPriceRates } from "@/lib/itemPriceForm";
import { ItemPricing } from "@/components/custody/ItemPricing";
import { SellingPriceFields } from "@/components/custody/SellingPriceFields";
import { followsShopify } from "@/lib/shopifyShelf";
import { photoAt } from "@/lib/shopifyStones";
import { gemDetailRows } from "@/lib/gemDetails";
import { GemDetailFields } from "@/components/GemDetailFields";

/** Includes the item's current value even if it predates the locked list, so editing never silently drops it. */
function withCurrentValue(options: string[], current: string | null | undefined) {
  if (!current || options.includes(current)) return options;
  return [current, ...options].sort((a, b) => a.localeCompare(b));
}

async function attributeOptions(kind: "GEMSTONE_TYPE" | "CLARITY" | "CUT" | "CERTIFICATION") {
  const rows = await db.inventoryAttributeOption.findMany({
    where: { kind, active: true },
    orderBy: { name: "asc" },
  });
  return rows.map((r) => r.name);
}

const CATEGORY_LABELS: Record<string, string> = {
  RING: "Ring",
  NECKLACE: "Necklace",
  EARRING: "Earring",
  BRACELET: "Bracelet",
  BANGLE: "Bangle",
  PENDANT: "Pendant",
  LOOSE_STONE: "Loose stone",
  OTHER: "Other",
};

export default async function InventoryItemPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  const { id } = await params;

  // Inventory stock is visible company-wide — any staff member can open any item's detail
  // page, same as the list (see inventory/page.tsx). Editing stays scoped below.
  const item = await db.inventoryItem.findFirst({
    where: { id },
    include: { branch: true, brand: true, saleItems: { include: { sale: true } } },
  });
  if (!item) notFound();

  // Owner/Admin/Accountant manage any branch; everyone else can only edit items that
  // belong to their own branch, even though they can now *view* any branch's stock.
  const canEditThisItem = canManageInventory(session.roles) && (isCompanyWide(session.roles) || item.branchId === session.branchId);

  const [pendingEdit, brands, gemstoneTypes, clarities, cuts, certifications, otherBranches, certification, rates, shopify] = await Promise.all([
    canEditThisItem
      ? db.editRequest.findFirst({ where: { entityType: "INVENTORY", entityId: item.id, status: "PENDING" } })
      : Promise.resolve(null),
    canEditThisItem ? db.brand.findMany({ where: { active: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    canEditThisItem ? attributeOptions("GEMSTONE_TYPE") : Promise.resolve([]),
    canEditThisItem ? attributeOptions("CLARITY") : Promise.resolve([]),
    canEditThisItem ? attributeOptions("CUT") : Promise.resolve([]),
    canEditThisItem ? attributeOptions("CERTIFICATION") : Promise.resolve([]),
    canEditThisItem && item.status === "IN_STOCK"
      ? db.branch.findMany({ where: { id: { not: item.branchId } }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
    // GRL certificates/requests for this item — the ERP's stored copy only; rendering this page never calls the lab.
    getItemCertificationView(session, item),
    itemPriceRates(session),
    followsShopify(session.businessId, item.id),
  ]);
  const asking = askingPrice(item, session.currency);

  // The item's own QR label (see src/lib/itemQr.ts) — created here on first
  // view for items that predate the feature. Shown to every role that can
  // open the item; behind the same plan gate as the rest of the QR module.
  const labelCode = (await hasItemLabelFeature())
    ? ((await ensureItemLabelCodes([item.id], session.staffId)).get(item.id) ?? null)
    : null;
  const labelQr = labelCode
    ? await (async () => {
        const url = await qrScanUrl(labelCode);
        const scans = await db.qRScan.count({ where: { qrCode: { inventoryItemId: item.id } } });
        return { code: labelCode, url, symbol: buildQRSymbol(url), scans };
      })()
    : null;

  const detail: { label: string; value: string | null }[] = [
    { label: "Metal", value: [item.metalType, item.metalPurity].filter(Boolean).join(" · ") || null },
    {
      label: "Weight",
      value:
        item.grossWeightG || item.netWeightG
          ? `${item.grossWeightG ?? "—"}g gross / ${item.netWeightG ?? "—"}g net`
          : null,
    },
    { label: "Gemstone", value: item.gemstoneType },
    { label: "Carat", value: item.caratWeight ? `${item.caratWeight} ct` : null },
    { label: "Shape / cut", value: item.cut },
    { label: "Clarity", value: item.clarity },
    ...gemDetailRows(item),
    { label: "Certification", value: item.certification },
  ].filter((d) => d.value);

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div>
          <p className="text-sm text-stone-500">{item.sku}</p>
          <h1 className="page-title">{item.name}</h1>
          <p className="text-sm text-stone-500">
            {item.branch.name}
            {item.brand && <> · {item.brand.name}</>}
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {canViewSellingPrice(session.roles) && <span className="text-2xl font-semibold text-ink-900">{formatMoney(asking.amount, asking.currency)}</span>}
            <ItemStatusBadge status={item.status} />
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {canEditThisItem && <a href="#edit" className="btn-secondary max-sm:min-h-[44px]">Edit</a>}
          {labelQr && (
            <Link href={`/inventory/labels?ids=${item.id}`} className="btn-secondary">
              <QrCode size={16} aria-hidden="true" />
              Print label
            </Link>
          )}
          {canRunShop(session) && session.tools.length === 0 && item.status !== "SOLD" && (
            <Link href={`/listing-help/${item.id}`} className="btn-secondary max-sm:min-h-[44px]">Photos and words</Link>
          )}
          <PrintButton label="Print" />
        </div>
      </div>

      <div className="print-report-header">
        <h2 className="font-display text-xl font-semibold">{item.sku} — {item.name}</h2>
        <p className="text-sm text-stone-500">
          {item.branch.name}
          {item.brand && <> · {item.brand.name}</>} · Printed {formatDate(new Date())}
        </p>
      </div>

      {pendingEdit && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <p className="font-medium">An edit is awaiting Owner approval</p>
          <p className="mt-1 text-amber-700">
            {pendingEdit.fieldSummary} — requested{" "}
            {new Date(pendingEdit.createdAt).toLocaleDateString()}. No further edits can be made to this item
            until that request is approved or rejected.
          </p>
          {pendingEdit.requestedById === session.staffId && (
            <CancelRequestButton onCancel={withdrawEditRequest.bind(null, pendingEdit.id)} />
          )}
        </div>
      )}

      {shopify && (
        <p className="rounded-lg bg-blue-50 px-4 py-3 text-sm leading-relaxed text-blue-900 print:hidden">
          This piece follows Shopify. Change its name, price, photos or description{" "}
          <a href={shopify.link} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4 hover:no-underline">
            there
          </a>
          ; a change made here is replaced within minutes. Cost, notes and everything else are yours.
        </p>
      )}
      {/* On a phone: photo, where it is, its movements, then the details. Wider: photo beside where it is, details beside movements. */}
      <div className="grid items-start gap-6 md:grid-cols-2 [&>*:only-child]:md:col-span-2">
        {item.images.length > 0 && <ItemPhotos name={item.name} photos={item.images.map((src) => ({ large: photoAt(src, 1000), small: photoAt(src, 200) }))} />}
        {canOpen(session.tools, "/inventory/where") && <ItemCustodyPanel item={item} session={session} wide={item.images.length === 0} />}
        <div className="card grid min-w-0 grid-cols-2 gap-4 md:order-3">
          {detail.map((d) => (
            <div key={d.label}>
              <p className="text-xs text-stone-500">{d.label}</p>
              <p className="font-medium">{d.value}</p>
            </div>
          ))}
          {canViewCost(session.roles) && (
            <div>
              <p className="text-xs text-stone-500">Cost price</p>
              <p className="font-medium">{formatMoney(item.costPrice, session.currency)}</p>
            </div>
          )}
          {canViewSellingPrice(session.roles) && (
            <div>
              <p className="text-xs text-stone-500">Selling price</p>
              <p className="font-medium">{formatMoney(asking.amount, asking.currency)}</p>
              {asking.currency !== session.currency && (
                <p className="text-xs text-stone-500">{formatMoney(item.sellingPrice, session.currency)} in your books</p>
              )}
            </div>
          )}
          <div>
            <p className="text-xs text-stone-500">Quantity</p>
            <p className="flex items-center gap-2 font-medium">
              {item.quantity}
              {item.status === "IN_STOCK" && item.quantity <= item.lowStockAt && (
                <span className="badge bg-amber-100 text-amber-700">
                  {item.quantity === 1 ? "Last piece" : "Low stock"}
                </span>
              )}
            </p>
          </div>
        </div>
      </div>

      {labelQr && (
        <div className="card flex flex-col gap-4 print:hidden sm:flex-row sm:items-center" data-testid="item-qr-card">
          <div className="shrink-0 self-start rounded-xl border border-stone-200 bg-white p-3">
            <svg
              viewBox={`0 0 ${labelQr.symbol.modules} ${labelQr.symbol.modules}`}
              shapeRendering="crispEdges"
              role="img"
              aria-label={`QR code for ${item.sku}`}
              className="h-28 w-28"
            >
              <path d={labelQr.symbol.path} fill="#000" />
            </svg>
          </div>
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-medium">QR label</p>
            <p className="text-sm text-stone-600">
              Code <span className="font-mono font-semibold tracking-wider text-ink-900">{labelQr.code}</span> ·{" "}
              {labelQr.scans} scan{labelQr.scans === 1 ? "" : "s"}
            </p>
            <p className="break-all text-sm">
              <span className="text-stone-600">Public page: </span>
              <a href={labelQr.url} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
                {labelQr.url}
              </a>
            </p>
            <p className="text-xs text-stone-500">
              This code belongs to this item for good — scanning the sticker always opens this item&apos;s public page.
            </p>
            <Link href={`/inventory/labels?ids=${item.id}`} className="btn-primary">
              <QrCode size={16} aria-hidden="true" />
              Print label
            </Link>
          </div>
        </div>
      )}

      <ItemPricing item={item} session={session} />

      {item.notes && (
        <div className="card">
          <p className="text-xs text-stone-500">Notes</p>
          <p>{item.notes}</p>
        </div>
      )}

      {canOpen(session.tools, "/certification") && <GrlCertificateCard view={certification} />}

      <Papers session={session} item={item} />

      {canEditThisItem && !FLOW_MANAGED_STATUSES.includes(item.status) && (
        <div className="card">
          <p className="mb-2 text-sm font-medium">Status: {ITEM_STATUS_LABELS[item.status]}</p>
          <form action={updateInventoryStatus.bind(null, item.id)} className="flex gap-2 print:hidden">
            <select className="input max-w-[200px]" name="status" defaultValue={item.status} disabled={!!pendingEdit}>
              <option value="IN_STOCK">In stock</option>
              <option value="RESERVED">Reserved</option>
              <option value="IN_REPAIR">In repair</option>
              <option value="CONSIGNMENT">Consignment</option>
              <option value="SOLD">Sold</option>
            </select>
            <button type="submit" className="btn-secondary" disabled={!!pendingEdit}>
              Update status
            </button>
          </form>
          {session.role !== "OWNER" && (
            <p className="mt-2 text-xs text-stone-400 print:hidden">
              Changing this won&apos;t take effect until an Owner approves it.
            </p>
          )}
        </div>
      )}

      {canEditThisItem && otherBranches.length > 0 && (
        <div className="card print:hidden">
          <p className="mb-2 text-sm font-medium">Transfer to another branch</p>
          <p className="mb-3 text-xs text-stone-500">
            Unsellable at either branch until the destination confirms receipt — see{" "}
            <Link href="/inventory/transfers" className="text-brand-700 hover:underline">
              Stock Transfers
            </Link>
            .
          </p>
          <form action={initiateTransfer.bind(null, item.id)} className="flex flex-wrap items-end gap-3">
            <div>
              <label className="label">Send to</label>
              <select className="input" name="toBranchId" required>
                {otherBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Notes (optional)</label>
              <input className="input" type="text" name="notes" placeholder="e.g. requested by Downtown" />
            </div>
            <button type="submit" className="btn-secondary">
              Send
            </button>
          </form>
        </div>
      )}

      {canEditThisItem && (
        <div id="edit" className="card scroll-mt-20 print:hidden">
          <p className="mb-3 text-sm font-medium">Edit item details</p>
          <form action={updateInventoryItem.bind(null, item.id)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label">SKU</label>
              <input className="input" name="sku" defaultValue={item.sku} disabled={!!pendingEdit} required />
            </div>
            <div>
              <label className="label">Name</label>
              <input className="input" name="name" defaultValue={item.name} disabled={!!pendingEdit} required />
            </div>
            <div>
              <label className="label">Category</label>
              <select className="input" name="category" defaultValue={item.category} disabled={!!pendingEdit}>
                {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Metal type</label>
              <input className="input" name="metalType" defaultValue={item.metalType ?? ""} disabled={!!pendingEdit} />
            </div>
            <div>
              <label className="label">Metal purity</label>
              <input className="input" name="metalPurity" defaultValue={item.metalPurity ?? ""} disabled={!!pendingEdit} />
            </div>
            <div>
              <label className="label">Gross weight (g)</label>
              <input className="input" type="number" step="0.01" name="grossWeightG" defaultValue={item.grossWeightG ?? ""} disabled={!!pendingEdit} />
            </div>
            <div>
              <label className="label">Net weight (g)</label>
              <input className="input" type="number" step="0.01" name="netWeightG" defaultValue={item.netWeightG ?? ""} disabled={!!pendingEdit} />
            </div>
            <div>
              <label className="label">Gemstone type</label>
              <LockedOptionSelect
                name="gemstoneType"
                kind="GEMSTONE_TYPE"
                options={withCurrentValue(gemstoneTypes, item.gemstoneType)}
                defaultValue={item.gemstoneType ?? ""}
                allowEmpty
                disabled={!!pendingEdit}
              />
            </div>
            <div>
              <label className="label">Carat weight</label>
              <input className="input" type="number" step="0.01" name="caratWeight" defaultValue={item.caratWeight ?? ""} disabled={!!pendingEdit} />
            </div>
            <div>
              <label className="label">Clarity</label>
              <LockedOptionSelect
                name="clarity"
                kind="CLARITY"
                options={withCurrentValue(clarities, item.clarity)}
                defaultValue={item.clarity ?? ""}
                allowEmpty
                disabled={!!pendingEdit}
              />
            </div>
            <div>
              <label className="label">Shape / cut</label>
              <LockedOptionSelect
                name="cut"
                kind="CUT"
                options={withCurrentValue(cuts, item.cut)}
                defaultValue={item.cut ?? ""}
                allowEmpty
                disabled={!!pendingEdit}
              />
            </div>
            <div>
              <label className="label">Certification</label>
              <LockedOptionSelect
                name="certification"
                kind="CERTIFICATION"
                options={withCurrentValue(certifications, item.certification)}
                defaultValue={item.certification ?? ""}
                allowEmpty
                disabled={!!pendingEdit}
              />
            </div>
            <GemDetailFields defaults={item} disabled={!!pendingEdit} />
            {canViewCost(session.roles) && (
              <div>
                <label className="label">Cost price</label>
                <input className="input" type="number" step="0.01" name="costPrice" defaultValue={item.costPrice} disabled={!!pendingEdit} required />
              </div>
            )}
            {canViewSellingPrice(session.roles) ? (
              <SellingPriceFields defaultValue={asking.amount} defaultCurrency={asking.currency} rates={rates} defaultCarat={item.caratWeight} disabled={!!pendingEdit} hideWithoutCarat />
            ) : (
              <input type="hidden" name="sellingPrice" value={asking.amount} />
            )}
            <div>
              <label className="label">Low stock at</label>
              <input className="input" type="number" name="lowStockAt" defaultValue={item.lowStockAt} disabled={!!pendingEdit} />
            </div>
            {brands.length > 0 && (
              <div>
                <label className="label">Brand</label>
                <select className="input" name="brandId" defaultValue={item.brandId ?? ""} disabled={!!pendingEdit}>
                  <option value="">No specific brand</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="sm:col-span-2 rounded-lg border border-dashed border-brand-300 bg-brand-50/40 p-3">
              <ItemVisibilityFields item={{ ...item, tradePrice: dealerPrice(item, session.currency)?.amount ?? null }} showPrices={canViewSellingPrice(session.roles)} disabled={!!pendingEdit} />
              <div className="mt-2">
                <label className="label">Online description (optional)</label>
                <textarea
                  className="input"
                  name="onlineDescription"
                  defaultValue={item.onlineDescription ?? ""}
                  disabled={!!pendingEdit}
                  rows={2}
                  placeholder="Customer-facing description — falls back to the item name alone if left blank."
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="label">Notes</label>
              <textarea className="input" name="notes" defaultValue={item.notes ?? ""} disabled={!!pendingEdit} rows={2} />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" className="btn-primary" disabled={!!pendingEdit}>
                Save changes
              </button>
              {session.role !== "OWNER" && (
                <p className="mt-2 text-xs text-stone-400">
                  Saving will send this for an Owner to approve — nothing changes until then.
                </p>
              )}
            </div>
          </form>
        </div>
      )}

      <div className="card">
        <p className="mb-2 text-sm font-medium">Certificates &amp; documents</p>
        {item.documents.length > 0 ? (
          <ul className="mb-3 space-y-1">
            {item.documents.map((doc, i) => (
              <li key={doc}>
                <a
                  href={doc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-sm text-brand-700 hover:underline"
                >
                  <FileText size={16} aria-hidden="true" />
                  Document {i + 1}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-3 text-sm text-stone-400">No certificates or documents uploaded yet.</p>
        )}
        {canEditThisItem && (
          <form
            action={addInventoryDocuments.bind(null, item.id)}
            encType="multipart/form-data"
            className="flex flex-wrap items-center gap-2"
          >
            <input className="input max-w-xs" name="documents" type="file" accept="image/*,.pdf" multiple />
            <button type="submit" className="btn-secondary text-xs">
              <Plus size={14} aria-hidden="true" />
              Add
            </button>
          </form>
        )}
      </div>

      <div className="card">
        <p className="mb-2 flex items-center gap-2 text-sm font-medium">
          <GoogleDriveLogo size={16} aria-hidden="true" />
          Google Drive link
        </p>
        {item.driveLink ? (
          <a
            href={item.driveLink}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-sm text-brand-700 hover:underline"
          >
            {item.driveLink}
          </a>
        ) : (
          <p className="mb-3 text-sm text-stone-400">No Drive link added yet.</p>
        )}
        {canEditThisItem && (
          <form
            action={updateInventoryDriveLink.bind(null, item.id)}
            className="mt-3 flex flex-wrap items-center gap-2"
          >
            <input
              className="input max-w-sm"
              name="driveLink"
              type="url"
              placeholder="https://drive.google.com/…"
              defaultValue={item.driveLink ?? ""}
            />
            <button type="submit" className="btn-secondary text-xs">
              Save
            </button>
          </form>
        )}
      </div>

      {item.saleItems.length > 0 && canViewSellingPrice(session.roles) && (
        <div className="card">
          <p className="mb-2 text-sm font-medium">Sale history</p>
          <ul className="space-y-1 text-sm">
            {item.saleItems.map((si) => (
              <li key={si.id}>
                {si.sale.invoiceNumber} — {formatMoney(si.priceEach, session.currency)} on {formatDateTime(si.sale.createdAt)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
