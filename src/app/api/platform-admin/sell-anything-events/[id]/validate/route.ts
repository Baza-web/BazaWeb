import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";

export const dynamic = "force-dynamic";

const EVENT_FLAGS: Record<string, string> = {
  "promotion.payment_settled.v1": "allowSettlements",
  "promotion.refunded.v1": "allowRefunds",
  "marketplace.commission_earned.v1": "allowCommissions",
  "wallet.credit_purchased.v1": "allowCreditSales",
};

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!isPlatformSuperadmin(session.email)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const dryRun = body?.dryRun !== false;
  if (!dryRun) return NextResponse.json({ error: "Journal posting is disabled. Phase 2O supports validation and dry-run previews only." }, { status: 409 });

  const event = await db.sellAnythingEventInbox.findUnique({ where: { id } });
  if (!event) return NextResponse.json({ error: "Event receipt not found." }, { status: 404 });
  if (event.status === "PROCESSED") return NextResponse.json({ error: "Processed events are immutable." }, { status: 409 });

  const config = await db.sellAnythingIntegrationConfig.findUnique({ where: { businessId: event.businessId } });
  const flag = EVENT_FLAGS[event.eventType];
  const mapping = config?.accountMappings && typeof config.accountMappings === "object" ? (config.accountMappings as Record<string, { debitAccountId?: string; creditAccountId?: string }>)[event.eventType] : null;
  const enabled = Boolean(config?.enabled && flag && config[flag as keyof typeof config]);
  const [debit, credit, branch, staff] = await Promise.all([
    mapping?.debitAccountId ? db.account.findFirst({ where: { id: mapping.debitAccountId, businessId: event.businessId, active: true } }) : null,
    mapping?.creditAccountId ? db.account.findFirst({ where: { id: mapping.creditAccountId, businessId: event.businessId, active: true } }) : null,
    config?.branchId ? db.branch.findFirst({ where: { id: config.branchId, businessId: event.businessId } }) : null,
    config?.systemStaffId ? db.staff.findFirst({ where: { id: config.systemStaffId, businessId: event.businessId, active: true, deletedAt: null } }) : null,
  ]);
  const errors: string[] = [];
  if (!config?.enabled) errors.push("INTEGRATION_MAPPING_DISABLED");
  if (!enabled) errors.push("EVENT_TYPE_NOT_ENABLED");
  if (!debit || !credit || debit.id === credit.id) errors.push("ACCOUNT_MAPPING_INVALID");
  if (!branch) errors.push("BRANCH_MAPPING_INVALID");
  if (!staff) errors.push("SYSTEM_STAFF_MAPPING_INVALID");
  if (!Number.isSafeInteger(event.amountMinor) || event.amountMinor <= 0) errors.push("AMOUNT_INVALID");

  const amountLkr = event.amountMinor / 100;
  const preview = errors.length ? null : {
    businessId: event.businessId,
    branchId: branch!.id,
    createdById: staff!.id,
    debit: { accountId: debit!.id, accountCode: debit!.code, accountName: debit!.name, amountLkr },
    credit: { accountId: credit!.id, accountCode: credit!.code, accountName: credit!.name, amountLkr },
    balanced: true,
    journalWillBeCreated: false,
  };

  const updated = await db.sellAnythingEventInbox.update({
    where: { id },
    data: {
      status: errors.length ? "REJECTED" : "VALIDATED",
      attemptCount: { increment: 1 },
      lastAttemptAt: new Date(),
      lastErrorCode: errors.length ? errors.join(",") : null,
      reconciliationStatus: "PENDING",
    },
  });
  return NextResponse.json({ ok: errors.length === 0, dryRun: true, receiptId: updated.id, status: updated.status, errors, preview, note: "Dry run only. No journal entry or accounting balance was created." });
}
