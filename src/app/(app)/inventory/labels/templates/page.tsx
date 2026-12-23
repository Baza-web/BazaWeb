import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageLabelTemplates } from "@/lib/rbac";
import { getLabelTemplates } from "@/lib/itemQr";
import { qrScanUrl } from "@/lib/qr";
import { updateQrShowPrice } from "../actions";
import { ArrowLeft, Plus } from "@/components/icons";

/**
 * Owner/Admin/Manager only (canManageLabelTemplates) — hard-gated here with
 * the same denial copy as every other gated page, and again inside each
 * action this page calls. Printing itself lives one level up and is open to
 * every role; this page is only the business-wide settings.
 */
export default async function LabelTemplatesPage() {
  const session = await requireSessionOrRedirect();
  if (!canManageLabelTemplates(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const [templates, business, exampleUrl] = await Promise.all([
    getLabelTemplates(),
    db.business.findUnique({ where: { id: session.businessId }, select: { qrShowPrice: true, name: true } }),
    qrScanUrl("…"),
  ]);

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/inventory/labels" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          <ArrowLeft size={14} aria-hidden="true" />
          Print labels
        </Link>
        <h1 className="page-title mt-1">Label templates &amp; settings</h1>
      </div>

      <section className="card" aria-labelledby="templates-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="templates-title" className="section-title">
            Saved label sizes
          </h2>
          <Link href="/inventory/labels" className="btn-secondary text-sm">
            <Plus size={16} aria-hidden="true" />
            New template
          </Link>
        </div>
        <p className="mt-1 text-sm text-stone-600">
          These are the sizes staff choose from when printing. The starter sizes are only a guess at common label stock — open
          one and type the real measurements from your label roll&apos;s box.
        </p>
        {templates.length === 0 ? (
          <p className="mt-4 text-sm text-stone-600">
            No saved sizes. Staff can still print with a custom size; use New template to save one.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {templates.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-ink-900">{t.name}</p>
                  <p className="text-sm text-stone-600">
                    {t.widthMm} × {t.heightMm} mm · QR {t.qrSizeMm} mm · text {t.fontSizePt} pt
                    {t.twoPanel ? ` · two panels of ${t.panelWidthMm} mm with a ${t.panelGapMm} mm gap` : t.layout === "QR_TOP" ? " · QR on top" : " · QR on the left"}
                  </p>
                </div>
                <Link href={`/inventory/labels?template=${t.id}`} className="btn-secondary text-sm">
                  Edit<span className="sr-only"> {t.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="public-page-title">
        <h2 id="public-page-title" className="section-title">
          Public QR page
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Anyone who scans a label sees that item&apos;s page for {business?.name ?? "your business"} — photos, name, SKU and its
          gem and metal details. Cost price, supplier and customer details are never shown there.
        </p>
        <form action={updateQrShowPrice} className="mt-4 space-y-3">
          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm text-ink-900">
            <input
              type="checkbox"
              name="qrShowPrice"
              defaultChecked={business?.qrShowPrice ?? false}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-stone-300 text-brand-600 focus:ring-brand-500"
            />
            <span>
              Show price on QR page
              <span className="block text-xs text-stone-600">
                Off: the selling price is not shown to anyone who scans. On: every item&apos;s current selling price is public on its
                page. Currently <span className="font-semibold">{business?.qrShowPrice ? "on" : "off"}</span>.
              </span>
            </span>
          </label>
          <button type="submit" className="btn-primary">
            Save
          </button>
        </form>
        <p className="mt-4 break-all text-xs text-stone-500">Labels link to: {exampleUrl}</p>
      </section>
    </div>
  );
}
