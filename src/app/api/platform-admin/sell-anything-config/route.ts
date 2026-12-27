import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";

export const dynamic = "force-dynamic";

async function authorize() {
  const session = await requireSessionOrRedirect();
  return isPlatformSuperadmin(session.email);
}

export async function GET(request: NextRequest) {
  if (!await authorize()) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const slug = request.nextUrl.searchParams.get("businessSlug") || process.env.SELL_ANYTHING_ERP_BUSINESS_SLUG;
  if (!slug) return NextResponse.json({ error: "Set SELL_ANYTHING_ERP_BUSINESS_SLUG or provide a business slug." }, { status: 400 });
  const business = await db.business.findUnique({ where: { slug }, select: { id: true, name: true, slug: true } });
  if (!business) return NextResponse.json({ error: "Business not found." }, { status: 404 });
  const [config, branches, staff, accounts] = await Promise.all([
    db.sellAnythingIntegrationConfig.findUnique({ where: { businessId: business.id } }),
    db.branch.findMany({ where: { businessId: business.id }, select: { id: true, name: true, isMain: true }, orderBy: { name: "asc" } }),
    db.staff.findMany({ where: { businessId: business.id, active: true, deletedAt: null }, select: { id: true, name: true, email: true, role: true, branchId: true }, orderBy: { name: "asc" } }),
    db.account.findMany({ where: { businessId: business.id, active: true }, select: { id: true, code: true, name: true, type: true }, orderBy: { code: "asc" } }),
  ]);
  return NextResponse.json({ business, config, branches, staff, accounts });
}

export async function PUT(request: NextRequest) {
  if (!await authorize()) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.businessSlug !== "string") return NextResponse.json({ error: "Business slug is required." }, { status: 400 });
  const business = await db.business.findUnique({ where: { slug: body.businessSlug }, select: { id: true } });
  if (!business) return NextResponse.json({ error: "Business not found." }, { status: 404 });

  const branchId = typeof body.branchId === "string" ? body.branchId : null;
  const systemStaffId = typeof body.systemStaffId === "string" ? body.systemStaffId : null;
  const enabled = body.enabled === true;
  const flags = {
    allowSettlements: body.allowSettlements === true,
    allowRefunds: body.allowRefunds === true,
    allowCommissions: body.allowCommissions === true,
    allowCreditSales: body.allowCreditSales === true,
  };
  const mappings = body.accountMappings;
  if (!mappings || typeof mappings !== "object" || Array.isArray(mappings)) return NextResponse.json({ error: "Account mappings must be an object." }, { status: 400 });

  const [branch, staff, accounts] = await Promise.all([
    branchId ? db.branch.findFirst({ where: { id: branchId, businessId: business.id }, select: { id: true } }) : null,
    systemStaffId ? db.staff.findFirst({ where: { id: systemStaffId, businessId: business.id, active: true, deletedAt: null }, select: { id: true } }) : null,
    db.account.findMany({ where: { businessId: business.id, active: true }, select: { id: true, type: true } }),
  ]);
  if (branchId && !branch) return NextResponse.json({ error: "Selected branch does not belong to this business." }, { status: 400 });
  if (systemStaffId && !staff) return NextResponse.json({ error: "Selected system staff member is not active in this business." }, { status: 400 });

  const accountMap = new Map(accounts.map((account) => [account.id, account.type]));
  const required = ["promotion.payment_settled.v1", "promotion.refunded.v1", "marketplace.commission_earned.v1", "wallet.credit_purchased.v1"];
  for (const eventType of required) {
    const entry = mappings[eventType];
    if (entry === undefined || entry === null) continue;
    if (typeof entry !== "object" || typeof entry.debitAccountId !== "string" || typeof entry.creditAccountId !== "string" ||
        entry.debitAccountId === entry.creditAccountId || !accountMap.has(entry.debitAccountId) || !accountMap.has(entry.creditAccountId)) {
      return NextResponse.json({ error: "Each configured event mapping must use two different active accounts belonging to the selected ERP business." }, { status: 400 });
    }
  }
  if (enabled && (!branchId || !systemStaffId)) return NextResponse.json({ error: "Select a branch and active system staff member before enabling the integration." }, { status: 400 });

  const config = await db.sellAnythingIntegrationConfig.upsert({
    where: { businessId: business.id },
    create: { businessId: business.id, branchId, systemStaffId, enabled, ...flags, accountMappings: mappings, updatedByEmail: (await requireSessionOrRedirect()).email },
    update: { branchId, systemStaffId, enabled, ...flags, accountMappings: mappings, updatedByEmail: (await requireSessionOrRedirect()).email },
  });
  return NextResponse.json({ ok: true, config });
}
