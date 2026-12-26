import "server-only";
import { Prisma } from "@prisma/client";
import { externalAppUrl } from "./externalApp";
import { db, unscopedDb } from "./db";
import { gemLabPublicUrl } from "./gemlab";
import { BACKGROUND, GemLabApiError, INTERACTIVE, checkPrintedCertificate, gemLabApiConfigured } from "./gemlabApi";
import { VALID_CERTIFICATE_STATUSES, labShortName, readPrintedCode, whyNotThisPiece, type PublicCheck } from "./gemlabContract";
import { applyCertificate, certificateSnapshot, emptyCertificateSummary, markMissing } from "./gemlabSync";
import { rivalLinks } from "./gemlabPublic";

/**
 * Certificates of any lab on GemLab OS, checked by the QR printed on them.
 * Nobody needs the lab's key for it: the lab's system answers anybody who
 * holds the paper. Three uses: the marketplace's page "Verify a certificate",
 * a seller putting a certificate on a piece, and the timer that keeps those
 * true afterwards.
 */
export type PrintedAnswer = { state: "off" } | { state: "unreadable" } | { state: "busy" } | { state: "unknown" } | { state: "found"; check: PublicCheck };

export async function askAboutPrinted(typed: string): Promise<PrintedAnswer> {
  if (!gemLabApiConfigured()) return { state: "off" };
  const code = readPrintedCode(typed);
  if (!code) return { state: "unreadable" };
  try {
    const check = await checkPrintedCertificate(code, INTERACTIVE);
    return check ? { state: "found", check } : { state: "unknown" };
  } catch (err) {
    if (!(err instanceof GemLabApiError)) throw err;
    return err.kind === "not_configured" ? { state: "off" } : { state: "busy" };
  }
}

/** Where anybody can look the certificate up at GemLab OS by its number. The code in the QR is never shown: having it is how a seller proves to hold the paper. */
export function lookupUrl(certificateNumber: string, scanned?: string): string | null {
  const link = externalAppUrl(scanned);
  const home = gemLabPublicUrl() ?? (link && new URL(link).origin);
  return home ? `${home.replace(/\/$/, "")}/verify/${encodeURIComponent(certificateNumber)}` : null;
}

type Piece = { id: string; businessId: string; category: string; gemstoneType: string | null; caratWeight: number | null; grossWeightG: number | null };

/** Puts a certificate on a piece, for whoever holds the paper. The caller has checked that this person may change the piece. */
export async function linkPrinted(piece: Piece, typed: string, staffId: string): Promise<{ error: string } | { number: string; lab: string }> {
  const code = readPrintedCode(typed);
  if (code && !("qr" in code)) return { error: "That is the certificate's number. Scan the QR on it instead: that shows you have the certificate in your hand." };
  const answer = await askAboutPrinted(typed);
  if (answer.state === "off") return { error: "No partner lab is connected yet. You can add the report of another lab below." };
  if (answer.state === "unreadable") return { error: "That isn't the QR of a lab certificate. Scan the one printed on the certificate." };
  if (answer.state === "busy") return { error: "The lab's system didn't answer. Please try again in a minute." };
  if (answer.state === "unknown") return { error: "No GemLog partner lab knows this QR. Is it from another lab? Then add it below as a report from outside." };
  const { check } = answer;
  if (!check.certificate || !VALID_CERTIFICATE_STATUSES.includes(check.status)) {
    return { error: check.status === "SUPERSEDED" ? `${check.laboratoryName} has replaced certificate ${check.certificateNumber} with a newer one. Scan the new certificate.` : `${check.laboratoryName} has withdrawn certificate ${check.certificateNumber}. Please ask the lab.` };
  }
  const against = whyNotThisPiece(piece, check.certificate.subject, { proven: false, grossWeightG: check.grossWeightG });
  if (against) return { error: `${against} Scan the right certificate, or put the piece right first.` };

  const mine = await db.gemLabCertificateLink.findFirst({
    where: { businessId: piece.businessId, certificateNumber: check.certificateNumber },
    select: { inventoryItemId: true, inventoryItem: { select: { name: true } } },
  });
  if (mine) return { error: mine.inventoryItemId === piece.id ? "This certificate is on the piece already." : `This certificate is on another piece of yours: ${mine.inventoryItem.name}. Take it off there first.` };
  if ((await rivalLinks([check.certificateNumber], piece.businessId)).length > 0) return { error: "Another shop on GemLog shows this certificate now. If the stone is yours today, ask them to take it off, or write to us on the Help page." };

  const url = lookupUrl(check.certificateNumber, typed.trim());
  const snapshot = certificateSnapshot({ ...check.certificate, verificationUrlRaw: url }, { laboratoryId: null, laboratoryName: check.laboratoryName }, new Date());
  if (!snapshot.verificationUrl) return { error: "That QR doesn't lead to our partner labs. Scan the one printed on the certificate." };
  try {
    await db.gemLabCertificateLink.create({ data: { businessId: piece.businessId, inventoryItemId: piece.id, ...snapshot, publicCheck: true, linkedByStaffId: staffId } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { error: "This certificate is on a piece of yours already." };
    throw err;
  }
  return { number: check.certificateNumber, lab: labShortName(check.laboratoryName) };
}

const EVERY = 20 * 60 * 60 * 1000;
const PER_RUN = 100;

/** Once a day each: does the lab still stand by it? Part of the timer that also asks through the labs' own keys. */
export async function refreshPrinted(): Promise<{ checked: number; noLongerValid: number }> {
  const summary = emptyCertificateSummary();
  if (!gemLabApiConfigured()) return { checked: 0, noLongerValid: 0 };
  const now = new Date();
  const links = await unscopedDb.gemLabCertificateLink.findMany({
    where: { publicCheck: true, lastSyncedAt: { lt: new Date(now.getTime() - EVERY) }, inventoryItem: { status: { not: "SOLD" } } },
    orderBy: { lastSyncedAt: "asc" },
    take: PER_RUN,
  });
  let silent = 0;
  for (const link of links) {
    let check: PublicCheck | null;
    try {
      check = await checkPrintedCertificate({ number: link.certificateNumber }, BACKGROUND);
      silent = 0;
    } catch (err) {
      if (!(err instanceof GemLabApiError)) throw err;
      if (++silent >= 2) break; // it is down, not this certificate; the next run asks again
      continue;
    }
    if (!check) {
      await markMissing(link.businessId, link, now, summary);
      // Asked today, so the next run starts with the others.
      await unscopedDb.gemLabCertificateLink.updateMany({ where: { id: link.id }, data: { lastSyncedAt: now } });
      continue;
    }
    // Withdrawn: the lab says nothing more about it, so what we knew stays, with its new state.
    const certificate = check.certificate ?? { certificateNumber: link.certificateNumber, type: link.type, status: check.status, issuedAt: link.issuedAt, statusChangedAt: now, supersededByCertificateNumber: null, verificationUrlRaw: null, laboratoryName: check.laboratoryName, subject: link.subject as never, submissionId: null };
    await applyCertificate(link.businessId, link, { ...certificate, verificationUrlRaw: link.verificationUrl }, { laboratoryId: null, laboratoryName: check.laboratoryName }, now, summary);
  }
  return { checked: summary.checked, noLongerValid: summary.noLongerValid + summary.missing };
}
