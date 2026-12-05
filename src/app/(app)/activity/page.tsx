import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canViewActivityLog } from "@/lib/rbac";
import { formatDateTime, formatDate } from "@/lib/utils";
import { PrintButton } from "@/components/PrintButton";
import { ClockCounterClockwise } from "@/components/icons";
import type { Prisma } from "@prisma/client";

const PAGE_SIZE = 50;

const ENTITY_TYPE_LABELS: Record<string, string> = {
  ORDER: "Order",
  TASK: "Task",
  ATTENDANCE: "Attendance",
  LEAVE: "Leave",
  ROSTER: "Roster",
};

const ENTITY_TYPE_STYLES: Record<string, string> = {
  ORDER: "bg-amber-100 text-amber-700",
  TASK: "bg-sky-100 text-sky-700",
  ATTENDANCE: "bg-emerald-100 text-emerald-700",
  LEAVE: "bg-violet-100 text-violet-700",
  ROSTER: "bg-blue-100 text-blue-700",
};

export default async function ActivityLogPage({
  searchParams,
}: {
  searchParams: Promise<{
    staff?: string;
    entityType?: string;
    from?: string;
    to?: string;
    page?: string;
  }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canViewActivityLog(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }
  const params = await searchParams;

  const filters: Prisma.StaffActivityLogWhereInput[] = [];
  if (params.staff) filters.push({ staffId: params.staff });
  if (params.entityType) filters.push({ entityType: params.entityType });
  if (params.from) filters.push({ createdAt: { gte: new Date(params.from) } });
  if (params.to) {
    const to = new Date(params.to);
    to.setHours(23, 59, 59, 999);
    filters.push({ createdAt: { lte: to } });
  }

  const where: Prisma.StaffActivityLogWhereInput = filters.length ? { AND: filters } : {};
  const page = Math.max(1, Number(params.page) || 1);

  const [total, entries, staffList, entityTypeRows] = await Promise.all([
    db.staffActivityLog.count({ where }),
    db.staffActivityLog.findMany({
      where,
      include: { staff: true },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.staff.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.staffActivityLog.findMany({ select: { entityType: true }, distinct: ["entityType"] }),
  ]);

  const entityTypes = entityTypeRows.map((r) => r.entityType);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function qs(overrides: Record<string, string | undefined>) {
    const merged = { ...params, ...overrides };
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
    return `?${sp.toString()}`;
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-center justify-between print:hidden">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <ClockCounterClockwise size={26} className="text-brand-500" aria-hidden="true" />
            Activity log
          </h1>
          <p className="text-sm text-stone-500">
            Every routine update any staff member makes that doesn&apos;t need approval — order status changes,
            task updates, clocking in/out, and leave — so Owner and Admin can see what&apos;s happening without
            waiting on an edit or deletion request. {total} record{total === 1 ? "" : "s"} matching these filters.
          </p>
        </div>
        <PrintButton selector="#activity-log-table" label="Print" />
      </div>

      <div className="print-report-header">
        <h2 className="font-display text-xl font-semibold">Activity log</h2>
        <p className="text-sm text-stone-500">Printed {formatDate(new Date())}</p>
      </div>

      <form className="card grid grid-cols-2 gap-3 sm:grid-cols-4 print:hidden">
        <div>
          <label className="label">Staff member</label>
          <select className="input" name="staff" defaultValue={params.staff ?? ""}>
            <option value="">All staff</option>
            {staffList.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Type</label>
          <select className="input" name="entityType" defaultValue={params.entityType ?? ""}>
            <option value="">All types</option>
            {entityTypes.map((t) => (
              <option key={t} value={t}>{ENTITY_TYPE_LABELS[t] ?? t}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">From</label>
          <input className="input" type="date" name="from" defaultValue={params.from ?? ""} />
        </div>
        <div>
          <label className="label">To</label>
          <input className="input" type="date" name="to" defaultValue={params.to ?? ""} />
        </div>
        <div className="col-span-2 sm:col-span-4">
          <button type="submit" className="btn-secondary text-sm">Apply filters</button>
          <Link href="/activity" className="ml-2 text-sm text-stone-500 hover:underline">Clear</Link>
        </div>
      </form>

      <div id="activity-log-table" className="card overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>When</th>
              <th>Staff</th>
              <th>Type</th>
              <th>Action</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap">{formatDateTime(e.createdAt)}</td>
                <td className="font-medium">{e.staff.name}</td>
                <td>
                  <span className={`badge ${ENTITY_TYPE_STYLES[e.entityType] ?? "bg-stone-100 text-stone-600"}`}>
                    {ENTITY_TYPE_LABELS[e.entityType] ?? e.entityType}
                  </span>
                </td>
                <td>{e.action}</td>
                <td className="max-w-md">{e.summary}</td>
              </tr>
            ))}
            {entries.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-stone-400">
                  No activity matches these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm print:hidden">
            <Link href={qs({ page: String(Math.max(1, page - 1)) })} className={`btn-secondary ${page <= 1 ? "pointer-events-none opacity-40" : ""}`}>
              Previous
            </Link>
            <span className="text-stone-500">Page {page} of {totalPages}</span>
            <Link href={qs({ page: String(Math.min(totalPages, page + 1)) })} className={`btn-secondary ${page >= totalPages ? "pointer-events-none opacity-40" : ""}`}>
              Next
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
