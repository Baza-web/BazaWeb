/**
 * What gem people ask about a stone besides type, weight and cut. Always the
 * owner's own statement, never the lab's: a lab's findings live on the linked
 * certificate, and public pages say which is which.
 *
 * Plain text with suggestions rather than a fixed list — origins and colour
 * names differ between traders, and a wrong forced choice is worse than a word.
 */
import { labIn } from "./stoneReportRules";

export const GEM_DETAIL_FIELDS = [
  {
    key: "color",
    label: "Colour",
    placeholder: "Royal blue, pigeon blood…",
    max: 60,
    suggestions: ["Royal blue", "Cornflower blue", "Light blue", "Teal", "Yellow", "Pink", "Purple", "Orange", "White", "Padparadscha", "Pigeon blood red", "Vivid red", "Pinkish red", "Vivid green", "Bluish green", "Parti colour", "Colour change"],
  },
  {
    key: "origin",
    label: "Origin",
    placeholder: "Sri Lanka, Mozambique…",
    max: 60,
    suggestions: ["Sri Lanka", "Madagascar", "Mozambique", "Myanmar (Burma)", "Thailand", "Cambodia", "Kashmir", "Tanzania", "Kenya", "Nigeria", "Zambia", "Colombia", "Brazil", "Afghanistan", "Pakistan", "Tajikistan", "Vietnam", "Australia", "USA (Montana)"],
  },
  {
    key: "treatment",
    label: "Treatment",
    placeholder: "Heated, unheated…",
    max: 160,
    suggestions: ["Unheated", "Heated", "Heated with residue", "Beryllium heated", "Glass filled", "No oil", "Minor oil", "Moderate oil", "Significant oil", "Irradiated", "Not tested"],
  },
  { key: "dimensionsMm", label: "Measurements (mm)", placeholder: "8.10 × 6.50 × 4.20", max: 40, suggestions: [] },
] as const satisfies readonly { key: string; label: string; placeholder: string; max: number; suggestions: readonly string[] }[];

export type GemDetailKey = (typeof GEM_DETAIL_FIELDS)[number]["key"];
export type GemDetails = Record<GemDetailKey, string | null>;
export const GEM_DETAIL_SELECT = { color: true, origin: true, treatment: true, dimensionsMm: true } as const;

/** "8.1x6.5*4.2 mm" → "8.1 × 6.5 × 4.2"; anything that isn't numbers is left as typed. */
export function tidyMeasurements(value: string): string {
  const bare = value.replace(/\s*mm\.?\s*$/i, "").trim();
  const parts = bare.split(/\s*[x×*]\s*/i);
  return parts.length > 1 && parts.every((p) => /^\d+([.,]\d+)?$/.test(p)) ? parts.map((p) => p.replace(",", ".")).join(" × ") : bare;
}

export function cleanGemDetail(key: GemDetailKey, value: unknown): string | null {
  const max = GEM_DETAIL_FIELDS.find((f) => f.key === key)!.max;
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
  return (key === "dimensionsMm" ? tidyMeasurements(text) : text) || null;
}

/** Only the fields the form really had: one it didn't show must keep its value. An emptied box clears it. */
export function gemDetailsFromForm(form: FormData): Partial<GemDetails> {
  return Object.fromEntries(GEM_DETAIL_FIELDS.filter((f) => form.has(f.key)).map((f) => [f.key, cleanGemDetail(f.key, form.get(f.key))]));
}

/** Rows for a specification list, in the order traders read them. */
export function gemDetailRows(stone: GemDetails): { label: string; value: string | null }[] {
  return [
    { label: "Colour", value: stone.color },
    { label: "Origin", value: stone.origin },
    { label: "Treatment", value: stone.treatment },
    { label: "Measurements", value: stone.dimensionsMm ? `${stone.dimensionsMm} mm` : null },
  ];
}

/** Trade room: treatment changes a stone's value several times over, so a dealer is told when it wasn't stated. */
export function tradeGemDetailRows(stone: GemDetails & { category: string }) {
  return gemDetailRows(stone).map((r) => (r.label === "Treatment" && !r.value && stone.category === "LOOSE_STONE" ? { ...r, value: "Not stated, ask the seller" } : r));
}

export const NOT_STATED = "Not stated";

/**
 * The label of a stone on the marketplace. For a loose stone, weight,
 * treatment, origin and report are always there: what the seller left out says
 * so, because a buyer must not take silence for "untreated". `look` marks what
 * a buyer should ask about: a treatment nobody has stated.
 */
export function stonePaperRows(
  piece: GemDetails & { category: string; gemstoneType: string | null; caratWeight: number | null; metal: string | null; certification: string | null; certificates: unknown[]; reports?: { labName: string; checkedAt: Date | null }[] },
): { label: string; value: string; look?: boolean }[] {
  const loose = piece.category === "LOOSE_STONE";
  // The best report there is: one a lab on GemLab OS confirms, then one we looked up, then the seller's word.
  const outside = [...(piece.reports ?? [])].sort((a, b) => Number(Boolean(b.checkedAt)) - Number(Boolean(a.checkedAt)))[0];
  const named = labIn(piece.certification);
  const report = piece.certificates.length > 0 ? "Partner lab" : outside?.checkedAt ? outside.labName : outside || named ? `${outside?.labName ?? named}, says seller` : piece.certification ? "Stated by seller" : loose ? "None shown" : null;
  const rows = [
    { label: "Metal", value: piece.metal },
    { label: "Stone", value: loose ? null : piece.gemstoneType },
    { label: "Weight", value: piece.caratWeight ? `${piece.caratWeight} ct` : loose ? NOT_STATED : null },
    { label: "Colour", value: piece.color },
    { label: "Size", value: piece.dimensionsMm ? `${piece.dimensionsMm.replace(/ × /g, "×")}\u00a0mm` : null },
    { label: "Treatment", value: piece.treatment ?? (needsTreatment(piece) ? NOT_STATED : null), look: !piece.treatment },
    { label: "Origin", value: piece.origin ?? (loose ? NOT_STATED : null) },
    { label: "Report", value: report },
  ];
  return rows.filter((r): r is { label: string; value: string; look?: boolean } => Boolean(r.value));
}

/**
 * The same facts in a few words, for a card among many. A loose stone always
 * says its weight, treatment, origin and report; a gap is written, never left out.
 */
export function stoneFacts(piece: Parameters<typeof stonePaperRows>[0]): { text: string; look?: boolean }[] {
  const gap: Record<string, string> = { Weight: "Weight not stated", Treatment: "Treatment not stated", Origin: "Origin not stated" };
  const words: Record<string, string> = { "Partner lab": "Partner lab certificate", "Stated by seller": "Report stated by seller", "None shown": "No report shown" };
  const report = (value: string) => words[value] ?? (value.endsWith(", says seller") ? value.replace(", says", " report, says") : `Verified by ${value}`);
  const wanted = piece.category === "LOOSE_STONE" ? ["Weight", "Treatment", "Origin", "Report"] : ["Metal", "Stone", "Treatment", "Report"];
  return stonePaperRows(piece)
    .filter((r) => wanted.includes(r.label))
    .map((r) => ({ text: r.label === "Report" ? report(r.value) : r.value === NOT_STATED ? gap[r.label] : r.label === "Treatment" && /^none/i.test(r.value) && statedUntreated(r.value) ? "No treatment" : r.value, look: r.look }));
}

/** Man-made or imitation stones. Asking whether they were heated makes no sense. */
const IMITATION = /cubic zirconia|\bcz\b|crystal|imitation|simulant|synthetic|glass|resin|enamel|-tone\b/i;
/** Must a buyer be told when the seller says nothing about treatment? */
export const needsTreatment = (piece: { category: string; gemstoneType: string | null }) => piece.category === "LOOSE_STONE" || Boolean(piece.gemstoneType && !IMITATION.test(piece.gemstoneType));

/** Only the whole statement counts: "Unheated, glass filled" is not an untreated stone. */
const UNTREATED = /^(none( \((natural|untreated)\))?|unheated|not heated|no heat(ing|ed)?|untreated|not treated|no treatment|no oil|no indications? of (heating|heat|treatment|clarity enhancement|oil)|natural,? unheated)\.?$/i;
export const statedUntreated = (treatment: string | null) => UNTREATED.test(treatment?.trim() ?? "");

/** Lab wording for "we didn't look", which must never end up on a shop page as if it were the answer. */
const NO_FINDING = /^(not (requested|tested|determined|applicable|specified|stated|available|reported|given)|n\/?a|unknown|undetermined|undeterminable|[-–—.]+)\.?$/i;

/**
 * What a linked certificate can fill in on the item: only boxes that are still
 * empty, so nothing the owner typed is ever replaced, and never a cut-off statement.
 */
export function missingFromCertificate(
  item: GemDetails & { cut: string | null },
  subject: { color?: string | null; origin?: string | null; treatment?: string | null; dimensionsMm?: string | null; shape?: string | null; cut?: string | null },
): Partial<GemDetails & { cut: string }> {
  const found: Partial<GemDetails & { cut: string }> = {};
  for (const f of GEM_DETAIL_FIELDS) {
    const value = subject[f.key]?.trim();
    if (!item[f.key] && value && value.length <= f.max && !NO_FINDING.test(value)) found[f.key] = cleanGemDetail(f.key, value);
  }
  const shape = [...new Set([subject.shape?.trim(), subject.cut?.trim()].filter((v) => v && !NO_FINDING.test(v)))].join(" · ");
  if (!item.cut && shape) found.cut = shape;
  return found;
}

/** One short line: "Royal blue · Sri Lanka · Unheated". */
export function gemDetailLine(stone: Pick<GemDetails, "color" | "origin" | "treatment">): string | null {
  return [stone.color, stone.origin, stone.treatment].filter(Boolean).join(" · ") || null;
}

export const SELLER_STATED = "Details are stated by the seller. A lab's own findings are on its certificate.";
