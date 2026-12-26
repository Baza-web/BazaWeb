import { requireSession } from "@/lib/auth";
import { unscopedDb } from "@/lib/db";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { canViewCertification, isCompanyWide } from "@/lib/rbac";
import { PUBLIC_ITEM } from "@/lib/storefront";

export const dynamic = "force-dynamic";

const gone = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * The soft copy of a lab report. Opens for the business's own people who may
 * see certificates, for the platform owner, and for a buyer only while the
 * seller shows it and the piece is for sale. Everybody else gets the same
 * answer as for one that doesn't exist.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = await unscopedDb.stoneReport.findUnique({ where: { id }, select: { businessId: true, showCopy: true, refusedNote: true, inventoryItemId: true, inventoryItem: { select: { branchId: true } } } });
  if (!report) return gone();

  const forBuyers = report.showCopy && report.refusedNote === null && (await unscopedDb.inventoryItem.count({ where: { ...PUBLIC_ITEM, id: report.inventoryItemId, businessId: report.businessId } })) > 0;
  if (!forBuyers) {
    const session = await requireSession().catch(() => null);
    if (!session) return gone();
    const own = session.businessId === report.businessId && canViewCertification(session.roles) && (isCompanyWide(session.roles) || session.branchId === report.inventoryItem.branchId);
    if (!own && !(await isPlatformSuperadmin(session))) return gone();
  }

  const copy = await unscopedDb.stoneReportCopy.findUnique({ where: { reportId: id }, select: { mime: true, bytes: true } });
  if (!copy) return gone();
  const pdf = copy.mime === "application/pdf";
  return new Response(new Uint8Array(copy.bytes), {
    headers: {
      "Content-Type": copy.mime,
      "Content-Disposition": `inline; filename="lab-report.${pdf ? "pdf" : copy.mime.split("/")[1]}"`,
      "Cache-Control": "private, no-store", // the seller can take it back at any moment
      "X-Content-Type-Options": "nosniff",
      ...(pdf ? {} : { "Content-Security-Policy": "default-src 'none'; sandbox" }),
      "X-Robots-Tag": "noindex",
    },
  });
}
