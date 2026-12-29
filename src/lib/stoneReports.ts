import "server-only";
import { Prisma } from "@prisma/client";
import type { ActiveSession } from "./auth";
import { db, unscopedDb } from "./db";
import { canRunShop } from "./myShop";
import { canChangeItemCertification } from "./rbac";
import { COPY_BYTES, MOST_REPORTS, labNameFrom, soundsLikeOurs, stillChecked, type OutsideReport } from "./stoneReportRules";
import { canOpen } from "./tools";
import { detectFileKind } from "./uploads";

/** May this person change the papers of a piece? In a free shop whoever runs the shop, elsewhere whoever may edit the piece. */
export const canChangePapers = (session: ActiveSession, item: { branchId: string }) =>
  canChangeItemCertification(session, item) && (canOpen(session.tools, "/inventory") || (session.tools.includes("shop") && canRunShop(session)));

/** The piece, if it is this business's and this person may change its papers. */
export async function pieceForPapers(session: ActiveSession, itemId: string) {
  const item = await db.inventoryItem.findFirst({
    where: { id: String(itemId), businessId: session.businessId },
    select: { id: true, businessId: true, branchId: true, sku: true, name: true, category: true, gemstoneType: true, caratWeight: true, grossWeightG: true, status: true },
  });
  return item && canChangePapers(session, item) ? item : null;
}

const MIME: Record<string, string> = { ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".pdf": "application/pdf" };
/** All soft copies of one business together: they are in the database, and in every backup of it. */
const ROOM = { freeShop: 100 * 1024 * 1024, others: 2 * 1024 * 1024 * 1024 };

export type ReportInput = { labName: string; reportNumber: string; showCopy: boolean; file: File | null };

/** Adds a report to a piece, or changes one. The caller has checked `pieceForPapers`. */
export async function saveReport(session: ActiveSession, item: { id: string }, reportId: string | null, input: ReportInput): Promise<{ error: string; field?: string } | { id: string; labName: string }> {
  const labName = labNameFrom(input.labName);
  const reportNumber = input.reportNumber.trim().replace(/\s+/g, " ");
  if (labName.length < 2 || labName.length > 60) return { error: "Write which lab made the report, for example GRS.", field: "labName" };
  if (soundsLikeOurs(labName)) return { error: "For a GemLog partner lab, scan the QR on the certificate instead.", field: "labName" };
  if (!/^[\w][\w ./-]{2,59}$/.test(reportNumber)) return { error: "Write the report number as it is printed on the report.", field: "reportNumber" };

  let copy: { mime: string; size: number; bytes: Buffer } | null = null;
  if (input.file && input.file.size > 0) {
    if (input.file.size > COPY_BYTES) return { error: "That file is too large. It can have up to 3 MB.", field: "copy" };
    const bytes = Buffer.from(await input.file.arrayBuffer());
    const mime = MIME[detectFileKind(bytes)?.ext ?? ""];
    if (!mime) return { error: "Use a photo or a PDF of the report.", field: "copy" };
    copy = { mime, size: bytes.byteLength, bytes };
  }

  try {
    return await db.$transaction(async (tx) => {
      // One after the other for a business, so two phones can't both take the last place.
      await tx.$queryRaw`SELECT 1 FROM "Business" WHERE "id" = ${session.businessId} FOR UPDATE`;
      const had = reportId ? await tx.stoneReport.findFirst({ where: { id: reportId, inventoryItemId: item.id, businessId: session.businessId }, select: { id: true, labName: true, reportNumber: true } }) : null;
      if (reportId && !had) return { error: "That report is no longer here. Load the page again." };
      if (!had && (await tx.stoneReport.count({ where: { inventoryItemId: item.id, businessId: session.businessId } })) >= MOST_REPORTS) return { error: `A piece can have ${MOST_REPORTS} reports. Take one off first.` };
      if (copy) {
        const used = (await tx.stoneReportCopy.aggregate({ where: { businessId: session.businessId, ...(had ? { reportId: { not: had.id } } : {}) }, _sum: { size: true } }))._sum.size ?? 0;
        if (used + copy.size > (canOpen(session.tools, "/inventory") ? ROOM.others : ROOM.freeShop)) return { error: "Your soft copies take up all the space there is. Take off one you no longer need.", field: "copy" };
      }
      const same = had && had.labName === labName && had.reportNumber === reportNumber && !copy;
      const data = { labName, reportNumber, showCopy: input.showCopy, ...(same ? {} : { checkedAt: null, checkedByEmail: null, checkedCarats: null, refusedNote: null }) };
      const report = had
        ? await tx.stoneReport.update({ where: { id: had.id, businessId: session.businessId }, data })
        : await tx.stoneReport.create({ data: { ...data, businessId: session.businessId, inventoryItemId: item.id, createdByStaffId: session.staffId } });
      if (copy) await tx.stoneReportCopy.upsert({ where: { reportId: report.id, businessId: session.businessId }, create: { ...copy, reportId: report.id, businessId: session.businessId }, update: { ...copy, createdAt: new Date() } });
      return { id: report.id, labName };
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { error: "This report is on the piece already.", field: "reportNumber" };
    throw err;
  }
}

export const copyUrl = (reportId: string) => `/api/stone-report/${reportId}`;

/** What buyers read about reports from outside. Never one the platform owner refused. */
export async function publicReportsForItems(items: { id: string; businessId: string; caratWeight: number | null }[]): Promise<Map<string, OutsideReport[]>> {
  const byItem = new Map<string, OutsideReport[]>();
  if (items.length === 0) return byItem;
  const of = new Map(items.map((i) => [i.id, i]));
  const reports = await unscopedDb.stoneReport.findMany({
    where: { inventoryItemId: { in: [...of.keys()] }, refusedNote: null },
    select: { id: true, inventoryItemId: true, businessId: true, labName: true, reportNumber: true, showCopy: true, checkedAt: true, checkedCarats: true, copy: { select: { id: true } } },
    orderBy: { createdAt: "asc" },
  });
  for (const r of reports) {
    const item = of.get(r.inventoryItemId)!;
    if (item.businessId !== r.businessId) continue;
    const seen = { labName: r.labName, reportNumber: r.reportNumber, checkedAt: stillChecked(r, item.caratWeight), copyUrl: r.showCopy && r.copy ? copyUrl(r.id) : null };
    byItem.set(item.id, [...(byItem.get(item.id) ?? []), seen]);
  }
  return byItem;
}
