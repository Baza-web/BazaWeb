import "server-only";
import { db } from "./db";
import { attendanceDays, leaveDays, payrollFigures } from "./payrollMath";

/**
 * Pulls real attendance + approved leave for the period and turns them into
 * a payroll figure (the rule is payrollFigures in ./payrollMath).
 * `adjustment` (bonus or deduction, positive or negative) is applied on top.
 */
export async function calculatePayroll(staffId: string, periodStart: Date, periodEnd: Date, baseSalary: number, adjustment: number) {
  const [logs, leaves] = await Promise.all([
    db.attendanceLog.findMany({ where: { staffId, clockInAt: { gte: periodStart, lte: periodEnd } }, select: { clockInAt: true } }),
    db.leaveRequest.findMany({ where: { staffId, status: "APPROVED", startDate: { lte: periodEnd }, endDate: { gte: periodStart } } }),
  ]);
  return payrollFigures(baseSalary, periodStart, periodEnd, attendanceDays(logs.map((l) => l.clockInAt), periodStart, periodEnd), leaveDays(leaves, periodStart, periodEnd), adjustment);
}
