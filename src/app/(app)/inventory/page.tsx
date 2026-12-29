import { askingPrice } from "@/lib/currency";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canViewCost, canViewSellingPrice, canDeleteOrRequest, canManageInventory, canPublishItems } from "@/lib/rbac";
import { formatMoney } from "@/lib/utils";
import { deleteInventoryItemPermanently } from "./actions";
import { DeleteRecordButton } from "@/components/DeleteRecordButton";
import { Plus } from "@phosphor-icons/react/ssr";
import { GemflowMark } from "@/components/GemflowLogo";
import { PhoneFold } from "@/components/PhoneFold";
import { photoAt } from "@/lib/shopifyStones";
import { PrintButton } from "@/components/PrintButton";
import { ExportButton } from "@/components/ExportButton";
import { ItemCertificationBadge } from "@/components/certification/badges";
import {
  ITEM_CERTIFICATION_FILTERS,
  ITEM_CERTIFICATION_INCLUDE,
  itemCertificationKinds,
  itemCertificationWhere,
} from "@/lib/gemlabViews";
import { itemVisibility } from "@/lib/itemVisibility";
import { hasItemLabelFeature } from "@/lib/itemQr";
import { PrintLabelsButton, SelectAllRowsCheckbox } from "@/components/labels/InventoryLabelSelection";
import { ItemStatusBadge } from "@/components/custody/MovementIcon";
import { canOpen } from "@/lib/tools";
import { ITEM_STATUS_LABELS } from "@/lib/custodyLabels";

const sentence = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; brandId?: string; branchId?: string; cert?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  const showCost = canViewCost(session.roles);
  const showSelling = canViewSellingPrice(session.roles);
  const canDelete = canDeleteOrRequest(session.roles);
  const canAdd = canManageInventory(session.roles);
  const { q, status, brandId, branchId, cert: certParam } = await searchParams;
  // Only the known values are ever used (in the query, the export link and the form).
  const cert = ITEM_CERTIFICATION_FILTERS.some((f) => f.value === certParam) ? certParam : undefined;

  // Inventory stock is visible company-wide to every role — every staff member can see
  // what's in stock at any branch (price visibility is still tiered, see canViewCost/
  // canViewSellingPrice above). This is intentionally broader than branchScope(), which
  // still gates who can EDIT a given item (see canEditThisItem in [id]/page.tsx).
  const [items, brands, branches, canPrintLabels] = await Promise.all([
    db.inventoryItem.findMany({
      where: {
        ...(branchId ? { branchId } : {}),
        ...(status ? { status: status as never } : {}),
        ...(brandId ? { brandId } : {}),
        ...itemCertificationWhere(cert),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { sku: { contains: q, mode: "insensitive" } },
                { gemstoneType: { contains: q, mode: "insensitive" } },
                { color: { contains: q, mode: "insensitive" } },
                { origin: { contains: q, mode: "insensitive" } },
                { treatment: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      // GRL certification is read from the ERP's stored copy — the list never calls the lab.
      include: { branch: true, brand: true, ...ITEM_CERTIFICATION_INCLUDE },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.brand.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.branch.findMany({ orderBy: { name: "asc" } }),
    // QR labels follow the QR module's plan gate (see src/lib/itemQr.ts); any role may print them.
    hasItemLabelFeature(),
  ]);

  const lowStock = items.filter((i) => i.status === "IN_STOCK" && i.quantity <= i.lowStockAt);

  return (
    <div className="list-page space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="page-title mr-auto sm:max-2xl:w-full">Inventory</h1>
        <PhoneFold label="More" picks className="flex flex-wrap gap-2">
          <ExportButton
            href={`/api/export/inventory?${new URLSearchParams({
              ...(q ? { q } : {}),
              ...(status ? { status } : {}),
              ...(brandId ? { brandId } : {}),
              ...(branchId ? { branchId } : {}),
              ...(cert ? { cert } : {}),
            }).toString()}`}
          />
          <PrintButton selector="#inventory-table" />
          {canOpen(session.tools, "/inventory/where") && (
            <Link href="/inventory/where" className="btn-secondary print:hidden">
              Where is my stock
            </Link>
          )}
          {canPrintLabels && <PrintLabelsButton tableSelector="#inventory-table" />}
          {canPublishItems(session.roles) && canOpen(session.tools, "/inventory/marketplace") && (
            <Link href="/inventory/marketplace" className="btn-secondary print:hidden">
              Marketplace
            </Link>
          )}
          {canAdd && (
            <Link href="/inventory/transfers" className="btn-secondary print:hidden">
              Transfers
            </Link>
          )}
          {canAdd && (
            <Link href="/inventory/bulk-add" className="btn-secondary print:hidden">
              Import
            </Link>
          )}
        </PhoneFold>
          {canAdd && (
            <Link href="/inventory/new" className="btn-primary max-sm:min-h-[44px] print:hidden">
              <Plus size={16} aria-hidden="true" />
              Add item
            </Link>
          )}
      </div>

      <div className="print-report-header">
        <h2 className="font-display text-xl font-semibold">Inventory report</h2>
        <p className="text-sm text-stone-500">Printed {new Date().toLocaleDateString()} — {items.length} item(s)</p>
      </div>

      {lowStock.length > 0 && (
        <div className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-800">
          {lowStock.length} item{lowStock.length > 1 ? "s" : ""} at or below the low-stock threshold.
        </div>
      )}

      <form className="card flex flex-wrap gap-2 max-sm:!border-0 max-sm:!bg-transparent max-sm:!p-0 max-sm:!shadow-none sm:gap-3 print:hidden" action="/inventory">
        <input
          className="input min-w-0 max-sm:min-h-[44px] max-sm:flex-1 max-sm:text-base sm:max-w-xs"
          type="search"
          enterKeyHint="search"
          aria-label="Search the stock"
          name="q"
          placeholder="Search by name, SKU, gemstone…"
          defaultValue={q}
        />
        <PhoneFold label="Filter" count={[status, brandId, branchId, cert].filter(Boolean).length} className="grid grid-cols-2 gap-2">
        <select className="input max-sm:min-h-[44px] sm:max-w-[180px]" name="status" aria-label="Status" defaultValue={status ?? ""}>
          <option value="">All statuses</option>
          {Object.entries(ITEM_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {brands.length > 0 && (
          <select className="input max-sm:min-h-[44px] sm:max-w-[180px]" name="brandId" aria-label="Brand" defaultValue={brandId ?? ""}>
            <option value="">All brands</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
        {branches.length > 1 && (
          <select className="input max-sm:min-h-[44px] sm:max-w-[180px]" name="branchId" aria-label="Branch" defaultValue={branchId ?? ""}>
            <option value="">All branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
        <select className="input max-sm:min-h-[44px] sm:max-w-[220px]" name="cert" defaultValue={cert ?? ""} aria-label="Lab certificate">
          <option value="">Any certification</option>
          {ITEM_CERTIFICATION_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
        <button type="submit" className="btn-secondary max-sm:col-span-2 max-sm:min-h-[44px]">
          <span className="sm:hidden">Show</span>
          <span className="max-sm:hidden">Filter</span>
        </button>
        </PhoneFold>
      </form>

      {canPrintLabels && items.length > 0 && (
        <p className="text-xs text-stone-500 max-sm:hidden print:hidden">
          Ticked items are included in Print and in Print labels. Use the tick box in the table header to tick or clear them all.
        </p>
      )}

      <div id="inventory-table" className="card phone-rows overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th className="w-8 print:hidden">
                <SelectAllRowsCheckbox tableSelector="#inventory-table" />
              </th>
              <th>SKU</th>
              <th>Name</th>
              <th className="hidden print:table-cell">Category</th>
              <th>Branch</th>
              <th>Brand</th>
              <th>Qty</th>
              {showCost && <th>Cost</th>}
              {showSelling && <th>Price</th>}
              <th>Status</th>
              {canDelete && <th className="print:hidden">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} data-print-row>
                <td className="p-tick print:hidden">
                  <input type="checkbox" data-print-checkbox data-item-id={item.id} defaultChecked className="h-4 w-4 rounded border-stone-300" aria-label={`Select ${item.sku} for printing`} />
                </td>
                <td className="p-hide">
                  <Link href={`/inventory/${item.id}`} className="text-brand-700 hover:underline">
                    {item.sku}
                  </Link>
                </td>
                <td className="p-main">
                  <span className="flex items-center gap-3">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-stone-100 text-stone-300 sm:h-10 sm:w-10 sm:rounded-lg print:hidden">
                      {item.images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={photoAt(item.images[0], 160)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                      ) : (
                        <GemflowMark size={20} />
                      )}
                    </span>
                    <span className="min-w-0">
                      <Link href={`/inventory/${item.id}`} className="p-open font-medium text-ink-900 [overflow-wrap:anywhere] hover:underline sm:font-normal">{item.name}</Link>
                      {item.visibility !== "SHOP" && (
                        <span className={`badge ml-2 max-sm:hidden ${itemVisibility(item.visibility).badge}`}>{itemVisibility(item.visibility).label}</span>
                      )}
                      <span className="block text-xs text-stone-500 max-sm:hidden print:hidden">{sentence(item.category)}</span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-stone-600 [overflow-wrap:anywhere] sm:hidden print:hidden">
                        {[item.sku, branches.length > 1 && !branchId ? item.branch.name : null, item.quantity !== 1 ? `${item.quantity} pieces` : null, item.visibility !== "SHOP" ? itemVisibility(item.visibility).label : null].filter(Boolean).join(" · ")}
                      </span>
                      {itemCertificationKinds(item).length > 0 && (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {itemCertificationKinds(item).map((kind) => (
                            <ItemCertificationBadge key={kind} kind={kind} />
                          ))}
                        </span>
                      )}
                    </span>
                  </span>
                </td>
                <td className="hidden print:table-cell">{item.category.replace("_", " ")}</td>
                <td className="p-hide">{item.branch.name}</td>
                <td className="p-hide text-xs text-stone-500">{item.brand?.name ?? "—"}</td>
                <td className="p-hide">
                  <span className={item.quantity <= item.lowStockAt ? "font-semibold text-amber-700" : undefined}>
                    {item.quantity}
                  </span>
                  {item.status === "IN_STOCK" && item.quantity <= item.lowStockAt && (
                    <span className="badge ml-2 bg-amber-100 text-amber-700">
                      {item.quantity === 1 ? "Last piece" : "Low stock"}
                    </span>
                  )}
                </td>
                {showCost && <td className="p-hide">{formatMoney(item.costPrice, session.currency)}</td>}
                {showSelling && <td className="p-end whitespace-nowrap max-sm:font-semibold">{formatMoney(askingPrice(item, session.currency).amount, askingPrice(item, session.currency).currency)}</td>}
                <td className="p-end">
                  <ItemStatusBadge status={item.status} />
                </td>
                {canDelete && (
                  <td className="p-hide print:hidden">
                    <div className="flex items-center gap-3">
                      <Link href={`/inventory/${item.id}`} className="text-xs text-brand-700 hover:underline">
                        Edit
                      </Link>
                      <DeleteRecordButton
                        action={deleteInventoryItemPermanently.bind(null, item.id)}
                        label="item"
                        isOwner={session.role === "OWNER"}
                        confirmMessage={`Permanently delete ${item.sku} — ${item.name}? This can't be undone.`}
                        requestMessage={`Request permanent deletion of ${item.sku} — ${item.name}? An Owner will need to approve it before anything happens.`}
                      />
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td
                  colSpan={8 + (showCost ? 1 : 0) + (showSelling ? 1 : 0) + (canDelete ? 1 : 0)}
                  className="py-6 text-center text-stone-400"
                >
                  {q || status || brandId || branchId || cert
                    ? "No items match your search or filters."
                    : "No inventory items recorded yet — use Add item to get started."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
