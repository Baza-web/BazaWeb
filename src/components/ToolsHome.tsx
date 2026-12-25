import Link from "next/link";
import type { ReactNode } from "react";
import { Amount } from "@/components/Amount";
import type { ActiveSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { memoOutstanding, OPEN_MEMO_STATUSES } from "@/lib/memoMath";
import {
  branchScope,
  canManageAccounting,
  canManageBrokers,
  canManageInventory,
  canManagePayroll,
  canManageRepairs,
  canPublishItems,
  canRecordSale,
  canReviewLeave,
  canUseNameNecklaces,
  canViewAttendance,
  canViewBooths,
  isCompanyWide,
} from "@/lib/rbac";
import { TOOLS, type ToolKey } from "@/lib/tools";
import { formatDate } from "@/lib/utils";

/**
 * The start page of a business that has single tools instead of the whole
 * system: one card per tool with today's numbers and the places to go. Each
 * figure follows the same roles as the page it comes from.
 */
export async function ToolsHome({ session }: { session: ActiveSession }) {
  const mine = TOOLS.filter((t) => session.tools.includes(t.key));
  const cards = await Promise.all(mine.map(async (t) => ({ ...t, ...(await CONTENT[t.key](session)) })));
  const shown = cards.filter((c) => c.figures.length > 0 || c.links.length > 0);

  return (
    <div className="space-y-6">
      <h1 className="page-title">Hello, {session.name.split(" ")[0]}</h1>
      {shown.length === 0 && <p className="card text-sm text-stone-600">There is nothing for your role here yet. Ask the owner of the business which pages you should have.</p>}
      <div className={`grid grid-cols-1 gap-4 ${shown.length > 1 ? "lg:grid-cols-2" : "max-w-3xl"}`}>
        {shown.map((c) => (
          <section key={c.key} className="card flex flex-col gap-4" aria-labelledby={`tool-${c.key}`}>
            <h2 id={`tool-${c.key}`} className="section-title">
              {c.name}
            </h2>
            {c.figures.length > 0 && (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                {c.figures.map(([label, value]) => (
                  <div key={label} className="flex flex-col-reverse justify-end">
                    <dt className="text-sm text-stone-600">{label}</dt>
                    <dd className="text-xl font-semibold tabular-nums text-ink-900">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="mt-auto flex flex-wrap gap-2">
              {c.links.map(([href, label], i) => (
                <Link key={href} href={href} className={`${i === 0 ? "btn-primary" : "btn-secondary"} min-h-[44px]`}>
                  {label}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

type Content = { figures: [string, ReactNode][]; links: [string, string][] };

const startOfDay = () => new Date(new Date().setHours(0, 0, 0, 0));
const startOfMonth = () => new Date(new Date().getFullYear(), new Date().getMonth(), 1);

/** Who may open Sales and WhatsApp orders. */
const canSell = (s: ActiveSession) => canManageAccounting(s.roles) || s.roles.includes("SALES");
/** Sales staff see their own sales only, as on the full dashboard. */
const salesOf = (s: ActiveSession) => (canManageAccounting(s.roles) ? branchScope(s) : { staffId: s.staffId });

const CONTENT: Record<ToolKey, (s: ActiveSession) => Promise<Content>> = {
  async shop(s) {
    if (!canPublishItems(s.roles)) return { figures: [], links: [] };
    const shown = await db.inventoryItem.count({ where: { ...branchScope(s), visibility: "PUBLIC", status: "IN_STOCK", quantity: { gt: 0 }, marketBlockedNote: null } });
    return { figures: [["Pieces to show", shown]], links: [["/my-shop", "My shop"], ["/my-shop/new", "Add a piece"]] };
  },
  async books(s) {
    if (!canManageAccounting(s.roles)) return { figures: [], links: canSell(s) ? [["/sales/new", "Record a sale"]] : [] };
    const scope = branchScope(s);
    const [ledger, owed] = await Promise.all([
      db.ledgerEntry.groupBy({ by: ["type"], where: { ...scope, date: { gte: startOfMonth() } }, _sum: { amount: true } }),
      db.sale.aggregate({ where: { ...scope, paymentStatus: { in: ["UNPAID", "PARTIAL"] } }, _sum: { total: true, amountPaid: true } }),
    ]);
    const sum = (type: string) => ledger.find((l) => l.type === type)?._sum.amount ?? 0;
    return {
      figures: [
        ["Income this month", <Amount key="i" value={sum("INCOME")} currency={s.currency} />],
        ["Expenses this month", <Amount key="e" value={sum("EXPENSE")} currency={s.currency} />],
        ["Customers owe you", <Amount key="o" value={(owed._sum.total ?? 0) - (owed._sum.amountPaid ?? 0)} currency={s.currency} />],
      ],
      links: [
        ["/accounting", "Add an expense"],
        ["/sales/new", "Record a sale"],
        ["/accounting/statements", "See the statements"],
      ],
    };
  },

  async people(s) {
    const today = startOfDay();
    const next = await db.rosterShift.findFirst({ where: { staffId: s.staffId, date: { gte: today } }, orderBy: { date: "asc" } });
    const nextShift: Content["figures"] = next ? [["Your next shift", `${formatDate(next.date)}, ${next.startTime}–${next.endTime}`]] : [];
    if (!canViewAttendance(s.roles)) {
      return { figures: nextShift, links: [["/roster", "My roster"], ["/leave", "Ask for leave"], ["/attendance", "My hours"]] };
    }
    const scope = branchScope(s);
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const [onRoster, atWork, leave] = await Promise.all([
      db.rosterShift.findMany({ where: { ...scope, date: { gte: today, lt: tomorrow } }, distinct: ["staffId"], select: { staffId: true } }),
      db.attendanceLog.count({ where: { ...scope, clockOutAt: null } }),
      canReviewLeave(s.roles) ? db.leaveRequest.count({ where: { status: "PENDING", staff: isCompanyWide(s.roles) ? {} : { branchId: s.branchId } } }) : null,
    ]);
    return {
      figures: [["On the roster today", onRoster.length], ["Clocked in now", atWork], ...(leave === null ? [] : [["Leave to answer", leave] as [string, ReactNode]])],
      links: [["/roster", "Plan the roster"], ["/attendance", "Attendance"], ["/leave", "Leave"], ...(canManagePayroll(s.roles) ? [["/accounting/payroll", "Payroll"] as [string, string]] : [])],
    };
  },

  async messages(s) {
    if (!canSell(s)) return { figures: [], links: [] };
    const [waiting, month] = await Promise.all([
      db.whatsAppInboundOrder.count({ where: { status: "PENDING" } }),
      db.whatsAppInboundOrder.count({ where: { status: "CONVERTED", receivedAt: { gte: startOfMonth() } } }),
    ]);
    return { figures: [["Waiting for you", waiting], ["Became orders this month", month]], links: [["/whatsapp-orders", "Look at the messages"], ["/orders", "Orders"], ["/sales", "Sales"]] };
  },

  async stock(s) {
    const [items, moving] = await Promise.all([
      db.inventoryItem.findMany({ where: { status: "IN_STOCK" }, select: { quantity: true, lowStockAt: true } }),
      db.stockTransfer.count({ where: { status: "IN_TRANSIT" } }),
    ]);
    return {
      figures: [["Items in stock", items.length], ["Running low", items.filter((i) => i.quantity <= i.lowStockAt).length], ["Moving between branches", moving]],
      links: [["/inventory", "See the stock"], ...(canManageInventory(s.roles) ? ([["/inventory/new", "Add an item"], ["/inventory/transfers", "Move stock"]] as [string, string][]) : [])],
    };
  },

  async counter(s) {
    if (!canSell(s)) return { figures: [], links: [] };
    const [today, drawers] = await Promise.all([
      db.sale.aggregate({ where: { ...salesOf(s), createdAt: { gte: startOfDay() } }, _sum: { total: true }, _count: true }),
      canManageAccounting(s.roles) ? db.cashDrawerSession.count({ where: { ...branchScope(s), closedAt: null } }) : null,
    ]);
    return {
      figures: [["Sold today", <Amount key="t" value={today._sum.total ?? 0} currency={s.currency} />], ["Sales today", today._count], ...(drawers === null ? [] : [["Cash drawers open", drawers] as [string, ReactNode]])],
      links: [["/sales/new", "New sale"], ["/sales", "All sales"], ...(drawers === null ? [] : [["/accounting/cash-drawer", "Cash drawer"] as [string, string]])],
    };
  },

  async customers(s) {
    const scope = branchScope(s);
    const [all, fresh] = await Promise.all([db.customer.count({ where: scope }), db.customer.count({ where: { ...scope, createdAt: { gte: startOfMonth() } } })]);
    return { figures: [["Customers", all], ["New this month", fresh]], links: [["/customers", "See the customers"], ...(canSell(s) ? [["/sales/new", "Record a sale"] as [string, string]] : [])] };
  },

  async jobs(s) {
    const open = { status: { notIn: ["COMPLETED", "CANCELLED", "DELIVERED"] as ("COMPLETED" | "CANCELLED" | "DELIVERED")[] }, ...(isCompanyWide(s.roles) ? {} : { branchId: s.branchId ?? "__none__" }) };
    const repairs = canManageRepairs(s.roles) || s.roles.includes("CRAFTSMAN");
    const [orders, late, fixing] = await Promise.all([
      db.order.count({ where: open }),
      db.order.count({ where: { ...open, currentDeadline: { lt: startOfDay() } } }),
      repairs ? db.repairOrder.count({ where: { ...(canManageRepairs(s.roles) ? branchScope(s) : { assignedToId: s.staffId }), status: { notIn: ["COMPLETED", "CANCELLED"] } } }) : null,
    ]);
    return {
      figures: [["Orders in hand", orders], ["Past their date", late], ...(fixing === null ? [] : [["Repairs in hand", fixing] as [string, ReactNode]])],
      links: [["/orders", "See the orders"], ...(repairs ? [["/repairs", "Repairs"] as [string, string]] : [])],
    };
  },

  async goods(s) {
    if (!canManageBrokers(s.roles)) return { figures: [], links: canSell(s) ? [["/sales/new", "Record a sale"], ["/inventory", "See the stock"]] : [] };
    const memos = await db.brokerMemo.findMany({
      where: { ...branchScope(s), status: { in: OPEN_MEMO_STATUSES } },
      select: { expectedReturnAt: true, items: { select: { quantity: true, returnedQuantity: true, soldQuantity: true, valueEach: true } } },
    });
    const lines = memos.flatMap((m) => m.items);
    const today = startOfDay();
    return {
      figures: [
        ["Pieces out", lines.reduce((n, l) => n + memoOutstanding(l), 0)],
        ["What they are worth", <Amount key="w" value={lines.reduce((n, l) => n + memoOutstanding(l) * l.valueEach, 0)} currency={s.currency} />],
        ["Late to come back", memos.filter((m) => m.expectedReturnAt && m.expectedReturnAt < today).length],
      ],
      links: [["/brokers", "Give goods out"], ["/brokers/buyers", "With customers"], ["/inventory", "See the stock"]],
    };
  },

  async fair(s) {
    if (!canViewBooths(s.roles)) return { figures: [], links: [] };
    const open = await db.booth.findMany({
      where: { ...branchScope(s), closedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, stones: { where: { status: "OUT" }, select: { id: true } }, sales: { select: { total: true } } },
    });
    const there = open.reduce((n, b) => n + b.stones.length, 0);
    const [only] = open;
    const straightThere: Content["links"] = open.length === 1 ? [canRecordSale(s.roles) && there > 0 ? [`/inventory/booths/${only.id}/sell`, `Sell at ${only.name}`] : [`/inventory/booths/${only.id}`, only.name]] : [];
    return {
      figures: [["Stands open now", open.length], ["Items there", there], ["Sold there", <Amount key="f" value={open.flatMap((b) => b.sales).reduce((n, sale) => n + sale.total, 0)} currency={s.currency} />]],
      links: [...straightThere, ["/inventory/booths", open.length === 0 && canManageInventory(s.roles) ? "Open a stand" : "All stands"], ["/inventory", "See the stock"]],
    };
  },

  async necklaces(s) {
    if (!canUseNameNecklaces(s.roles)) return { figures: [], links: [] };
    const [waiting, undecided, printed] = await Promise.all([
      db.necklaceName.count({ where: { printedAt: null } }),
      db.necklaceName.count({ where: { printedAt: null, design: null } }),
      db.necklaceName.count({ where: { printedAt: { gte: startOfMonth() } } }),
    ]);
    return {
      figures: [["Names on the list", waiting], ["Design not chosen yet", undecided], ["Printed this month", printed]],
      links: [["/name-necklaces", "Draw a name"], ["/name-necklaces/list", "Print many names"]],
    };
  },
};
