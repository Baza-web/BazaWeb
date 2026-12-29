import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageRoster, isCompanyWide, branchScope, COLLEAGUES } from "@/lib/rbac";
import { formatDate, isWeekendDate } from "@/lib/utils";
import { CalendarBlank, WarningCircle } from "@/components/icons";
import { RosterShiftForm } from "@/components/RosterShiftForm";
import { RosterRowActions } from "@/components/RosterRowActions";
import { CopyWeekButton } from "@/components/CopyWeekButton";
import { PrintButton } from "@/components/PrintButton";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function mondayOf(date: Date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d;
}

function toDateKey(d: Date) {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, n: number) {
  const copy = new Date(d);
  copy.setUTCDate(copy.getUTCDate() + n);
  return copy;
}

export default async function RosterPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const session = await requireSessionOrRedirect();
  const { week } = await searchParams;
  const manager = canManageRoster(session.roles);

  const base = week ? new Date(`${week}T00:00:00Z`) : new Date();
  const weekStart = mondayOf(Number.isNaN(base.getTime()) ? new Date() : base);
  const weekEnd = addDays(weekStart, 7);
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const weekStartKey = toDateKey(weekStart);

  const [staffList, weekShifts, myShifts] = await Promise.all([
    manager
      ? db.staff.findMany({
          where: { ...COLLEAGUES, ...branchScope(session), active: true, deletedAt: null },
          orderBy: [{ role: "asc" }, { name: "asc" }],
        })
      : Promise.resolve([]),
    manager
      ? db.rosterShift.findMany({
          where: { date: { gte: weekStart, lt: weekEnd }, ...branchScope(session) },
          include: { staff: true },
          orderBy: [{ date: "asc" }, { startTime: "asc" }],
        })
      : Promise.resolve([]),
    db.rosterShift.findMany({
      where: { staffId: session.staffId, date: { gte: mondayOf(new Date()) } },
      orderBy: { date: "asc" },
      take: 20,
    }),
  ]);

  const shiftsByStaffAndDate = new Map<string, Map<string, (typeof weekShifts)[number][]>>();
  for (const shift of weekShifts) {
    const dateKey = toDateKey(shift.date);
    if (!shiftsByStaffAndDate.has(shift.staffId)) shiftsByStaffAndDate.set(shift.staffId, new Map());
    const byDate = shiftsByStaffAndDate.get(shift.staffId)!;
    if (!byDate.has(dateKey)) byDate.set(dateKey, []);
    byDate.get(dateKey)!.push(shift);
  }

  const salesStaff = staffList.filter((s) => s.role === "SALES");
  const weekendGaps = weekDates
    .filter((d) => isWeekendDate(d))
    .filter((d) => {
      if (salesStaff.length === 0) return false;
      const dateKey = toDateKey(d);
      const covered = salesStaff.some((s) => shiftsByStaffAndDate.get(s.id)?.has(dateKey));
      return !covered;
    });

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Roster</h1>
        {manager && (
          <div className="flex items-center gap-2 print:hidden">
            <Link href={`/roster?week=${toDateKey(addDays(weekStart, -7))}`} className="btn-secondary text-xs">
              ← Prev week
            </Link>
            <Link href="/roster" className="btn-secondary text-xs">
              This week
            </Link>
            <Link href={`/roster?week=${toDateKey(addDays(weekStart, 7))}`} className="btn-secondary text-xs">
              Next week →
            </Link>
          </div>
        )}
      </div>

      {manager && (
        <>
          {weekendGaps.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                No Sales staff rostered on{" "}
                {weekendGaps.map((d) => formatDate(d)).join(" or ")} yet — weekend coverage is currently empty.
              </span>
            </div>
          )}

          <div id="roster-grid" className="card overflow-x-auto">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="section-title flex items-center gap-2 print:hidden">
                <CalendarBlank size={18} className="text-brand-500" aria-hidden="true" />
                Week of {formatDate(weekStart)}
              </h2>
              <div className="flex items-center gap-2 print:hidden">
                <CopyWeekButton weekStart={weekStartKey} />
                <PrintButton selector="#roster-grid" label="Print" />
              </div>
            </div>
            <table className="table-base">
              <thead>
                <tr>
                  <th>Staff</th>
                  {weekDates.map((d, i) => (
                    <th key={toDateKey(d)} className={isWeekendDate(d) ? "bg-amber-50 text-amber-700" : ""}>
                      {DAY_LABELS[i]} {formatDate(d)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {staffList.map((staff) => (
                  <tr key={staff.id}>
                    <td className="font-medium">{staff.name}</td>
                    {weekDates.map((d) => {
                      const dateKey = toDateKey(d);
                      const shifts = shiftsByStaffAndDate.get(staff.id)?.get(dateKey) ?? [];
                      return (
                        <td key={dateKey} className={isWeekendDate(d) ? "bg-amber-50" : ""}>
                          {shifts.length === 0 ? (
                            <span className="text-stone-300">—</span>
                          ) : (
                            <div className="flex flex-col gap-1">
                              {shifts.map((s) => (
                                <span key={s.id} className="badge bg-brand-100 text-brand-700" title={s.note ?? undefined}>
                                  {s.startTime}–{s.endTime}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {staffList.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-stone-400">
                      No active staff to roster yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="card max-w-lg print:hidden">
            <h2 className="section-title mb-3">Assign a shift</h2>
            <RosterShiftForm staffOptions={staffList.map((s) => ({ id: s.id, name: s.name }))} />
          </div>

          <div id="roster-week-table" className="card overflow-x-auto print:hidden">
            <h2 className="section-title mb-3">This week&apos;s shifts</h2>
            <table className="table-base">
              <thead>
                <tr>
                  <th>Staff</th>
                  <th>Date</th>
                  <th>Time</th>
                  <th>Note</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {weekShifts.map((shift) => (
                  <tr key={shift.id}>
                    <td className="font-medium">{shift.staff.name}</td>
                    <td>
                      {formatDate(shift.date)}
                      {shift.isWeekend && <span className="badge ml-2 bg-amber-100 text-amber-700">Weekend</span>}
                    </td>
                    <td>
                      {shift.startTime}–{shift.endTime}
                    </td>
                    <td className="text-stone-500">{shift.note ?? "—"}</td>
                    <td>
                      <RosterRowActions
                        shiftId={shift.id}
                        date={shift.date}
                        startTime={shift.startTime}
                        endTime={shift.endTime}
                        note={shift.note}
                      />
                    </td>
                  </tr>
                ))}
                {weekShifts.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-stone-400">
                      No shifts assigned this week yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div id="my-roster-table" className="card overflow-x-auto">
        <h2 className="section-title mb-3">Your upcoming shifts</h2>
        <table className="table-base">
          <thead>
            <tr>
              <th>Date</th>
              <th>Time</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {myShifts.map((shift) => (
              <tr key={shift.id}>
                <td>
                  {formatDate(shift.date)}
                  {shift.isWeekend && <span className="badge ml-2 bg-amber-100 text-amber-700">Weekend</span>}
                </td>
                <td>
                  {shift.startTime}–{shift.endTime}
                </td>
                <td className="text-stone-500">{shift.note ?? "—"}</td>
              </tr>
            ))}
            {myShifts.length === 0 && (
              <tr>
                <td colSpan={3} className="py-6 text-center text-stone-400">
                  No shifts assigned to you yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
