"use server";

import { revalidatePath } from "next/cache";
import type { FieldFormResult } from "@/components/FieldForm";
import { logActivity } from "@/lib/activityLog";
import { requireSessionOrRedirect } from "@/lib/auth";
import { db } from "@/lib/db";
import { linkPrinted } from "@/lib/gemlabCheck";
import { labShortName } from "@/lib/gemlabContract";
import { pieceForPapers, saveReport } from "@/lib/stoneReports";
import { tooMany } from "@/lib/visitorLimit";

/**
 * The papers of a piece: certificates of partner labs, put on it by their QR,
 * and reports of other labs. Every action finds the piece through
 * pieceForPapers, so a piece of another business or branch, or a role that may
 * not change it, ends the same way: Forbidden.
 */
async function mine(itemId: string) {
  const session = await requireSessionOrRedirect();
  const item = await pieceForPapers(session, itemId);
  if (!item) throw new Error("Forbidden");
  return { session, item };
}

function refresh(itemId: string) {
  revalidatePath(`/my-shop/${itemId}`);
  revalidatePath(`/inventory/${itemId}`);
  revalidatePath("/certificates");
}

const BUSY = { error: "That's a lot in one hour. Please try again a little later." };

export async function addPrintedCertificate(itemId: string, formData: FormData): Promise<FieldFormResult> {
  const { session, item } = await mine(itemId);
  if (tooMany(`papers:${session.businessId}`, 60)) return BUSY;
  const typed = String(formData.get("code") ?? "");
  if (!typed.trim()) return { error: "Scan the QR on the certificate, or paste its link.", field: "code" };
  const done = await linkPrinted(item, typed, session.staffId);
  if ("error" in done) return { ...done, field: "code" };
  await logActivity(session, { action: "Linked lab certificate", entityType: "INVENTORY", entityId: item.id, entityLabel: item.sku, summary: `Put ${done.lab} certificate ${done.number} on ${item.name} by its QR`, metadata: { certificateNumber: done.number } });
  refresh(item.id);
}

/** Only one put on by its QR. Those of the business's own lab are taken off on their own card. */
export async function removePrintedCertificate(itemId: string, linkId: string): Promise<FieldFormResult> {
  const { session, item } = await mine(itemId);
  const link = await db.gemLabCertificateLink.findFirst({ where: { id: String(linkId), inventoryItemId: item.id, businessId: session.businessId, publicCheck: true } });
  if (!link) return { error: "That certificate is no longer here. Load the page again." };
  await db.gemLabCertificateLink.deleteMany({ where: { id: link.id, businessId: session.businessId } });
  await logActivity(session, { action: "Unlinked lab certificate", entityType: "INVENTORY", entityId: item.id, entityLabel: item.sku, summary: `Took ${labShortName(link.laboratoryName)} certificate ${link.certificateNumber} off ${item.name}` });
  refresh(item.id);
}

export async function saveStoneReport(itemId: string, reportId: string | null, formData: FormData): Promise<FieldFormResult> {
  const { session, item } = await mine(itemId);
  if (tooMany(`papers:${session.businessId}`, 60)) return BUSY;
  const file = formData.get("copy");
  const done = await saveReport(session, item, reportId, {
    labName: String(formData.get("labName") ?? ""),
    reportNumber: String(formData.get("reportNumber") ?? ""),
    showCopy: formData.get("showCopy") === "on",
    file: file instanceof File ? file : null,
  });
  if ("error" in done) return done;
  await logActivity(session, { action: reportId ? "Changed lab report" : "Added lab report", entityType: "INVENTORY", entityId: item.id, entityLabel: item.sku, summary: `${reportId ? "Changed" : "Added"} the ${done.labName} report on ${item.name}` });
  refresh(item.id);
}

export async function removeStoneReport(itemId: string, reportId: string): Promise<FieldFormResult> {
  const { session, item } = await mine(itemId);
  const report = await db.stoneReport.findFirst({ where: { id: String(reportId), inventoryItemId: item.id, businessId: session.businessId }, select: { id: true, labName: true, reportNumber: true } });
  if (!report) return { error: "That report is no longer here. Load the page again." };
  await db.stoneReport.deleteMany({ where: { id: report.id, businessId: session.businessId } });
  await logActivity(session, { action: "Removed lab report", entityType: "INVENTORY", entityId: item.id, entityLabel: item.sku, summary: `Took the ${report.labName} report ${report.reportNumber} off ${item.name}` });
  refresh(item.id);
}
