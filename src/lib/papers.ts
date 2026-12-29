import "server-only";
import type { GemLabCertificateLink } from "@prisma/client";
import type { PaperCertificate, PaperReport } from "@/components/certification/PapersCard";
import type { SessionPayload } from "./auth";
import { db } from "./db";
import { certificateTypeLabel, isRenderableVerificationUrl, readStoredSubject, whyNotThisPiece } from "./gemlabContract";
import { certificateStanding } from "./gemlabViews";
import { branchScope } from "./rbac";
import { stillChecked } from "./stoneReportRules";
import { formatDate } from "./utils";

/** What the page of a piece and the page "Certificates" show of its papers. */
type Piece = { id: string; category: string; gemstoneType: string | null; caratWeight: number | null; grossWeightG: number | null };

function certificate(link: GemLabCertificateLink, piece: Piece): PaperCertificate {
  const against = whyNotThisPiece(piece, readStoredSubject(link.subject), { proven: !link.publicCheck });
  return {
    id: link.id,
    number: link.certificateNumber,
    lab: link.laboratoryName,
    typeLabel: certificateTypeLabel(link.type),
    url: isRenderableVerificationUrl(link.verificationUrl) ? link.verificationUrl : null,
    standing: certificateStanding(link),
    hiddenBecause: against,
  };
}

const COPY = { copy: { select: { id: true } } } as const;
type ReportRow = { id: string; labName: string; reportNumber: string; showCopy: boolean; checkedAt: Date | null; checkedCarats: number | null; refusedNote: string | null; copy: { id: string } | null };
const report = (r: ReportRow, piece: Piece): PaperReport => {
  const checked = stillChecked(r, piece.caratWeight);
  return { id: r.id, labName: r.labName, reportNumber: r.reportNumber, showCopy: r.showCopy, hasCopy: r.copy !== null, checkedOn: checked && formatDate(checked), refusedNote: r.refusedNote };
};

/** Certificates linked through the business's own lab key have their own card on the stock page, so only scanned ones are here. */
export async function papersOfPiece(session: SessionPayload, item: Piece) {
  const where = { businessId: session.businessId, inventoryItemId: item.id };
  const [links, reports] = await Promise.all([
    db.gemLabCertificateLink.findMany({ where: { ...where, publicCheck: true }, orderBy: { linkedAt: "asc" } }),
    db.stoneReport.findMany({ where, include: COPY, orderBy: { createdAt: "asc" } }),
  ]);
  return { certificates: links.map((l) => certificate(l, item)), reports: reports.map((r) => report(r, item)) };
}

export const PAPERS_SHOWN = 200;

/** Every paper of the business, piece by piece, newest first. */
export async function allPapers(session: SessionPayload) {
  const where = { businessId: session.businessId, inventoryItem: { is: branchScope(session) } };
  const piece = { select: { id: true, name: true, sku: true, images: true, category: true, gemstoneType: true, caratWeight: true, grossWeightG: true } } as const;
  const [links, reports] = await Promise.all([
    db.gemLabCertificateLink.findMany({ where, include: { inventoryItem: piece }, orderBy: { linkedAt: "desc" }, take: PAPERS_SHOWN }),
    db.stoneReport.findMany({ where, include: { inventoryItem: piece, ...COPY }, orderBy: { createdAt: "desc" }, take: PAPERS_SHOWN }),
  ]);
  return {
    certificates: links.map((l) => ({ ...certificate(l, l.inventoryItem), piece: l.inventoryItem })),
    reports: reports.map((r) => ({ ...report(r, r.inventoryItem), piece: r.inventoryItem })),
  };
}
