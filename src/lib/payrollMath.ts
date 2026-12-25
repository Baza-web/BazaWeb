import { round2 } from "./utils";

/** The payroll rule itself, without the database (src/lib/payroll.ts reads the clock-ins and leave). */

const DAY = 86_400_000;
const daysInclusive = (start: Date, end: Date) => Math.floor((end.getTime() - start.getTime()) / DAY) + 1;

/** Days with at least one clock-in. A period ends at the last moment of its last day (see the payroll page). */
export function attendanceDays(clockIns: Date[], start: Date, end: Date): number {
  return new Set(clockIns.filter((d) => d >= start && d <= end).map((d) => d.toISOString().slice(0, 10))).size;
}

/** Days of approved leave that fall inside the period. */
export function leaveDays(leaves: { startDate: Date; endDate: Date }[], start: Date, end: Date): number {
  return leaves.reduce((sum, l) => sum + Math.max(daysInclusive(l.startDate < start ? start : l.startDate, l.endDate > end ? end : l.endDate), 0), 0);
}

/** Approved leave is paid; any other day without a clock-in comes off the base salary, day by day. */
export function payrollFigures(baseSalary: number, start: Date, end: Date, daysPresent: number, leaveDaysTaken: number, adjustment: number) {
  const totalDays = daysInclusive(start, end);
  const perDayRate = totalDays > 0 ? baseSalary / totalDays : 0;
  const unpaidAbsentDays = Math.max(totalDays - daysPresent - leaveDaysTaken, 0);
  const deduction = round2(perDayRate * unpaidAbsentDays);
  return { daysPresent, leaveDaysTaken, totalDays, unpaidAbsentDays, deduction, netPay: round2(baseSalary - deduction + adjustment) };
}
