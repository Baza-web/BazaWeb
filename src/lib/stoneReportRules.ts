/**
 * Reports of labs that are not on GemLab OS (GRS, GIA…): the words for them,
 * and what counts. Plain rules, no database; saving is in src/lib/stoneReports.ts.
 * Such a report is the seller's word, until the platform owner has looked its
 * number up on that lab's own website.
 */

/** Offered while typing. Any other name can be written too. */
export const KNOWN_LABS = ["GRS", "GIA", "SSEF", "Gübelin", "Lotus Gemology", "AGL", "GIT", "AIGS", "IGI", "HRD", "GIC", "NGJA"] as const;

export const MOST_REPORTS = 3;
export const COPY_BYTES = 3 * 1024 * 1024;

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** "grs" → "GRS". An unknown lab stays as it was written. */
export function labNameFrom(typed: string): string {
  const name = typed.trim().replace(/\s+/g, " ");
  return KNOWN_LABS.find((l) => plain(l) === plain(name)) ?? name;
}

/** Our own names would read like our word for it. Those certificates come in by their QR (src/lib/gemlabCheck.ts). */
export const soundsLikeOurs = (labName: string) => /gem\s*-?\s*(log|lab\s*os)|partner\s*lab/i.test(labName);

/** The lab somebody named in the free text "Lab and number", when we know it. */
export function labIn(text: string | null | undefined): string | null {
  const words = plain(text ?? "");
  return KNOWN_LABS.find((l) => new RegExp(`(^|[^a-z])${plain(l)}([^a-z]|$)`).test(words)) ?? null;
}

export type OutsideReport = { labName: string; reportNumber: string; /** When the platform owner found it at the lab. */ checkedAt: Date | null; copyUrl: string | null };

const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);

/** The line in bold on the piece's page. */
export const reportTitle = (r: Pick<OutsideReport, "labName" | "checkedAt">) => (r.checkedAt ? `Verified by ${r.labName}` : `${r.labName} report, says the seller`);

export function reportWords(r: Pick<OutsideReport, "labName" | "checkedAt">): string {
  return r.checkedAt
    ? `We looked this number up with ${r.labName} on ${day(r.checkedAt)}, and it is a report for a stone of this weight.`
    : `This is what the seller says. Look the number up on ${r.labName}'s own website before you pay.`;
}

/** A look-up is about one stone. Another weight written on the piece since then, and it says nothing any more. */
export const stillChecked = (r: { checkedAt: Date | null; checkedCarats: number | null }, caratWeight: number | null) => (r.checkedAt && r.checkedCarats === caratWeight ? r.checkedAt : null);
