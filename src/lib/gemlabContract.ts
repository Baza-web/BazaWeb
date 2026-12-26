import { z } from "zod";

/**
 * GemLab Partner API contract v1 — the shapes, the runtime validation, and
 * the plain-words labels for them. See docs/gemlab-integration.md.
 *
 * GemLab is a separate product on someone else's server, so everything it
 * sends is treated as untrusted input: nothing below is used, stored or
 * rendered until it has been parsed here, anything that doesn't fit is
 * rejected (never "best-effort" stored), unknown extra fields are dropped,
 * every string is length-capped, and the one field that ends up as a
 * clickable link (`verificationUrl`) has to pass safeVerificationUrl()
 * first. Strings from here are only ever rendered as React text nodes.
 *
 * Deliberately no `import "server-only"`: there are no secrets in this
 * file, and client components import the labels/types from it.
 */

export const GEMLAB_SCOPES = {
  ping: "partner:ping",
  certificatesRead: "partner:certificates:read",
  submissionsWrite: "partner:submissions:write",
  submissionsRead: "partner:submissions:read",
} as const;

export const CERTIFICATE_TYPES = [
  "GEMSTONE_IDENTIFICATION",
  "DIAMOND_GRADING",
  "COLORED_STONE_ORIGIN",
  "JEWELLERY_APPRAISAL",
  "PEARL_IDENTIFICATION",
] as const;
export type CertificateType = (typeof CERTIFICATE_TYPES)[number];

export const CERTIFICATE_TYPE_LABELS: Record<CertificateType, string> = {
  GEMSTONE_IDENTIFICATION: "Gemstone identification",
  DIAMOND_GRADING: "Diamond grading",
  COLORED_STONE_ORIGIN: "Coloured stone origin",
  JEWELLERY_APPRAISAL: "Jewellery appraisal",
  PEARL_IDENTIFICATION: "Pearl identification",
};

/** Plain-words label for a certificate type — a type the lab adds later still reads sensibly instead of showing a raw code. */
export function certificateTypeLabel(type: string): string {
  if ((CERTIFICATE_TYPES as readonly string[]).includes(type)) return CERTIFICATE_TYPE_LABELS[type as CertificateType];
  return "Certificate";
}

export const CERTIFICATE_STATUSES = ["ISSUED", "AMENDED", "SUPERSEDED", "REVOKED"] as const;
export type CertificateStatus = (typeof CERTIFICATE_STATUSES)[number];

/** The only statuses a certificate may be shown under on a public page or an invoice. */
export const VALID_CERTIFICATE_STATUSES: readonly CertificateStatus[] = ["ISSUED", "AMENDED"];

export const CERTIFICATE_STATUS_LABELS: Record<CertificateStatus, string> = {
  ISSUED: "Valid",
  AMENDED: "Valid (amended)",
  SUPERSEDED: "Replaced",
  REVOKED: "Revoked",
};

export const SUBMISSION_STATUSES = ["REQUESTED", "RECEIVED", "CERTIFIED", "REJECTED", "CANCELLED"] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
export const OPEN_SUBMISSION_STATUSES: readonly SubmissionStatus[] = ["REQUESTED", "RECEIVED"];

export const ITEM_KINDS = ["GEMSTONE", "JEWELLERY"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const ITEM_KIND_LABELS: Record<ItemKind, string> = {
  GEMSTONE: "Loose stone",
  JEWELLERY: "Jewellery piece",
};

const SUBJECT_FIELDS = [
  "species",
  "variety",
  "color",
  "shape",
  "cut",
  "weightCarats",
  "dimensionsMm",
  "transparency",
  "origin",
  "treatment",
  "description",
] as const;
export type SubjectField = (typeof SUBJECT_FIELDS)[number];

export type CertificateSubject = { kind: ItemKind } & Record<SubjectField, string | null>;

export type GemLabCertificate = {
  certificateNumber: string;
  type: string;
  status: CertificateStatus;
  issuedAt: Date | null;
  statusChangedAt: Date | null;
  supersededByCertificateNumber: string | null;
  /** Raw value from the lab — never store or render this; run it through safeVerificationUrl() first. */
  verificationUrlRaw: string | null;
  laboratoryName: string | null;
  subject: CertificateSubject;
  submissionId: string | null;
};

export type GemLabSubmissionRecord = {
  id: string;
  externalReference: string;
  status: SubmissionStatus;
  itemKind: ItemKind;
  requestedCertificateType: string;
  description: string;
  notes: string | null;
  sampleNumber: string | null;
  certificateNumbers: string[];
  rejectionReason: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
};

/** How a lab is named in short places (badges, buttons, notification titles). GRL goes by its initials; any other lab by its own full name. */
export function labShortName(laboratoryName: string | null | undefined): string {
  if (!laboratoryName) return "Lab";
  return laboratoryName === "Gem Research Lab Ceylon" ? "GRL" : laboratoryName;
}

export type GemLabMe = {
  laboratoryId: string;
  laboratoryName: string | null;
  scopes: string[];
  credentialName: string | null;
};

/**
 * A certificate number as staff would type it. Kept strict on purpose: it
 * goes into a URL path (encoded, but there's no reason to let "../" or a
 * query string get that far), into a unique constraint, and onto invoices.
 */
export const CERTIFICATE_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{1,63}$/;

/** Trims and validates what a person typed; returns null when it can't be a certificate number. */
export function normalizeCertificateNumberInput(input: string): string | null {
  const trimmed = input.trim().replace(/\s+/g, "");
  if (!CERTIFICATE_NUMBER_PATTERN.test(trimmed) || trimmed.includes("..") || trimmed.includes("//")) return null;
  return trimmed;
}

/** The id GemLab assigns a submission ("sub_…") — it goes into a URL path too. */
export const SUBMISSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

const text = (max: number) =>
  z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1).max(max));

/** string | null | missing → trimmed string or null; anything else (a number, an object, something huge) fails the parse. */
const optionalText = (max: number) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" ? v.trim() : ""))
    .pipe(z.string().max(max))
    .transform((v) => (v === "" ? null : v));

const optionalDate = z.union([z.string(), z.null(), z.undefined()]).transform((v, ctx) => {
  if (v === null || v === undefined || v === "") return null;
  const date = new Date(v);
  if (Number.isNaN(date.getTime()) || v.length > 40) {
    ctx.addIssue({ code: "custom", message: "not a timestamp" });
    return z.NEVER;
  }
  return date;
});

const certificateNumberSchema = z
  .string()
  .transform((s) => s.trim())
  .pipe(z.string().regex(CERTIFICATE_NUMBER_PATTERN));

const subjectSchema = z
  .object({
    kind: z.enum(ITEM_KINDS),
    species: optionalText(200),
    variety: optionalText(200),
    color: optionalText(200),
    shape: optionalText(200),
    cut: optionalText(200),
    weightCarats: optionalText(40),
    dimensionsMm: optionalText(80),
    transparency: optionalText(200),
    origin: optionalText(200),
    treatment: optionalText(300),
    description: optionalText(500),
  })
  .strip();

const certificateSchema = z
  .object({
    certificateNumber: certificateNumberSchema,
    type: text(60),
    status: z.enum(CERTIFICATE_STATUSES),
    issuedAt: optionalDate,
    statusChangedAt: optionalDate,
    supersededByCertificateNumber: z
      .union([certificateNumberSchema, z.null(), z.undefined()])
      .transform((v) => v ?? null),
    verificationUrl: optionalText(500),
    laboratoryName: optionalText(200),
    subject: subjectSchema,
    submissionId: z
      .union([z.string().regex(SUBMISSION_ID_PATTERN), z.null(), z.undefined()])
      .transform((v) => v ?? null),
  })
  .strip();

const submissionSchema = z
  .object({
    id: z.string().regex(SUBMISSION_ID_PATTERN),
    externalReference: text(64),
    status: z.enum(SUBMISSION_STATUSES),
    itemKind: z.enum(ITEM_KINDS),
    requestedCertificateType: text(60),
    description: text(500),
    notes: optionalText(1000),
    sampleNumber: optionalText(64),
    certificateNumbers: z
      .union([z.array(certificateNumberSchema).max(50), z.null(), z.undefined()])
      .transform((v) => v ?? []),
    rejectionReason: optionalText(1000),
    createdAt: optionalDate,
    updatedAt: optionalDate,
  })
  .strip();

const meSchema = z
  .object({
    laboratoryId: text(100),
    laboratoryName: optionalText(200),
    scopes: z
      .union([z.array(z.string().max(100)).max(50), z.null(), z.undefined()])
      .transform((v) => v ?? []),
    credentialName: optionalText(200),
  })
  .strip();

/** Returns null (never throws) when the payload isn't a well-formed certificate. */
export function parseCertificate(payload: unknown): GemLabCertificate | null {
  const result = certificateSchema.safeParse(payload);
  if (!result.success) return null;
  const { verificationUrl, ...rest } = result.data;
  return { ...rest, verificationUrlRaw: verificationUrl };
}

export function parseSubmission(payload: unknown): GemLabSubmissionRecord | null {
  const result = submissionSchema.safeParse(payload);
  return result.success ? result.data : null;
}

export function parseMe(payload: unknown): GemLabMe | null {
  const result = meSchema.safeParse(payload);
  return result.success ? result.data : null;
}

/**
 * POST /certificates/status → { certificates, notFound }. One malformed
 * certificate in the batch is dropped (and reported in `malformed`) rather
 * than failing the other 99 — but a response that isn't that shape at all
 * returns null.
 */
export function parseCertificateStatusResponse(
  payload: unknown,
): { certificates: GemLabCertificate[]; notFound: string[]; malformed: number } | null {
  const envelope = z
    .object({ certificates: z.array(z.unknown()).max(200), notFound: z.array(z.unknown()).max(200).optional() })
    .safeParse(payload);
  if (!envelope.success) return null;
  const certificates: GemLabCertificate[] = [];
  let malformed = 0;
  for (const raw of envelope.data.certificates) {
    const parsed = parseCertificate(raw);
    if (parsed) certificates.push(parsed);
    else malformed++;
  }
  const notFound = (envelope.data.notFound ?? []).filter(
    (n): n is string => typeof n === "string" && n.length <= 64,
  );
  return { certificates, notFound, malformed };
}

export function parseSubmissionListResponse(
  payload: unknown,
): { submissions: GemLabSubmissionRecord[]; nextCursor: string | null; malformed: number } | null {
  const envelope = z
    .object({
      submissions: z.array(z.unknown()).max(200),
      nextCursor: z.union([z.string().max(500), z.null(), z.undefined()]).transform((v) => v || null),
    })
    .safeParse(payload);
  if (!envelope.success) return null;
  const submissions: GemLabSubmissionRecord[] = [];
  let malformed = 0;
  for (const raw of envelope.data.submissions) {
    const parsed = parseSubmission(raw);
    if (parsed) submissions.push(parsed);
    else malformed++;
  }
  return { submissions, nextCursor: envelope.data.nextCursor, malformed };
}

/**
 * The "GemLab host family" a verification link is allowed to point at,
 * derived from the server's own configuration — never from anything a user
 * or the API response supplies:
 *
 *  - the API host itself (GEMLAB_API_BASE_URL);
 *  - its parent when the API lives on a sub-host ("api.gemlab.example.com"
 *    → "gemlab.example.com", which is where the public verify pages live);
 *  - anything listed in GEMLAB_VERIFY_HOSTS (comma-separated hostnames), for
 *    a lab whose public verify site is on a different domain altogether.
 *
 * A candidate matches when it equals one of those or is a sub-host of one.
 */
export function verificationHostFamily(apiBaseUrl: string | undefined, extraHosts: string | undefined): string[] {
  const family = new Set<string>();
  if (apiBaseUrl) {
    try {
      const host = new URL(apiBaseUrl).hostname.toLowerCase();
      family.add(host);
      const labels = host.split(".");
      // Only strip the first label when the API host has 4+ labels, so what's
      // left is still a specific host ("gemlab.example.com") — never a bare
      // registrable domain, and never a public suffix like "co.uk" (which is
      // what "api.co.uk"-shaped 3-label hosts would collapse to). A lab on a
      // shorter host names its verify site in GEMLAB_VERIFY_HOSTS instead.
      if (labels.length >= 4 && !/^\d+$/.test(labels[labels.length - 1])) family.add(labels.slice(1).join("."));
    } catch {
      // Misconfigured base URL — leaves the family empty, so nothing validates.
    }
  }
  for (const raw of (extraHosts ?? "").split(",")) {
    const host = raw.trim().toLowerCase();
    if (/^[a-z0-9.-]+$/.test(host) && !host.startsWith(".") && !host.endsWith(".")) family.add(host);
  }
  return [...family];
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/**
 * Returns the URL only if it is safe to store and render as a link: an
 * absolute https URL, no embedded credentials, on the configured host
 * family. Plain http is accepted for localhost only, and only outside
 * production, so a developer can point this at a GemLab running on their
 * own machine. Anything else → null, and the UI simply shows no link.
 */
export function safeVerificationUrl(
  raw: string | null | undefined,
  config: { apiBaseUrl: string | undefined; extraHosts: string | undefined; allowLocalHttp: boolean },
): string | null {
  if (!raw || raw.length > 500) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  const isLocalHttp = url.protocol === "http:" && config.allowLocalHttp && LOCAL_HOSTS.has(host);
  if (url.protocol !== "https:" && !isLocalHttp) return null;
  const family = verificationHostFamily(config.apiBaseUrl, config.extraHosts);
  const inFamily = family.some((allowed) => host === allowed || host.endsWith("." + allowed));
  if (!inFamily) return null;
  return url.toString();
}

/** Defence in depth for values already in the database: render a link only if it is still an http(s) URL. */
export function isRenderableVerificationUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || (parsed.protocol === "http:" && LOCAL_HOSTS.has(parsed.hostname));
  } catch {
    return false;
  }
}

/** Reads a stored `subject` JSON column back into its typed shape, tolerating rows written by an older version. */
export function readStoredSubject(value: unknown): CertificateSubject {
  const parsed = subjectSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const empty = Object.fromEntries(SUBJECT_FIELDS.map((f) => [f, null])) as Record<SubjectField, string | null>;
  return { kind: "GEMSTONE", ...empty };
}

/* ------------------------------------------------------------------ */
/* "Is this the same stone?" — compare the lab's facts with the item's */
/* ------------------------------------------------------------------ */

export type ItemFacts = {
  gemstoneType: string | null;
  caratWeight: number | null;
  cut: string | null;
  color?: string | null;
  origin?: string | null;
  treatment?: string | null;
  dimensionsMm?: string | null;
};

export type ComparisonRow = {
  label: string;
  itemValue: string | null;
  labValue: string | null;
  /** match = agrees; differs = worth a second look; unknown = one side has nothing to compare. */
  verdict: "match" | "differs" | "unknown";
  note?: string;
};

/** Scales and rounding differ a little between a shop and a lab; beyond this it's worth a second look. */
export const WEIGHT_TOLERANCE_CT = 0.02;

/**
 * Trade names staff use for a stone vs. the mineral species a lab report
 * leads with — so "Sapphire" on the item and "Natural corundum" on the
 * certificate count as agreeing instead of raising a false alarm.
 */
const GEM_FAMILIES: string[][] = [
  ["corundum", "sapphire", "ruby", "padparadscha"],
  ["beryl", "emerald", "aquamarine", "morganite", "heliodor"],
  ["chrysoberyl", "alexandrite", "cymophane"],
  ["quartz", "amethyst", "citrine", "ametrine"],
  ["garnet", "tsavorite", "spessartite", "rhodolite", "pyrope", "almandine", "demantoid", "hessonite"],
  ["zoisite", "tanzanite"],
  ["feldspar", "moonstone", "sunstone", "labradorite"],
  ["olivine", "peridot"],
  ["tourmaline", "rubellite", "paraiba", "indicolite"],
  ["spodumene", "kunzite", "hiddenite"],
];

const STOP_WORDS = new Set(["natural", "cut", "the", "and", "a", "of", "stone", "gemstone", "loose", "modified", "mixed"]);

function tokens(value: string | null | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((t) => t.length > 1 && !STOP_WORDS.has(t)),
  );
}

function withFamilies(set: Set<string>): Set<string> {
  const expanded = new Set(set);
  for (const family of GEM_FAMILIES) {
    if (family.some((name) => set.has(name))) family.forEach((name) => expanded.add(name));
  }
  return expanded;
}

function overlaps(a: Set<string>, b: Set<string>): boolean {
  for (const t of a) if (b.has(t)) return true;
  return false;
}

/** A ruby and a sapphire are both corundum, and still not the same stone: where both sides use a trade name, those have to agree. */
function anotherTradeName(a: Set<string>, b: Set<string>): boolean {
  const names = (set: Set<string>) => new Set(GEM_FAMILIES.flatMap(([, ...trade]) => trade.filter((t) => set.has(t))).map((t) => (t === "padparadscha" ? "sapphire" : t)));
  const [x, y] = [names(a), names(b)];
  return x.size > 0 && y.size > 0 && !overlaps(x, y);
}

function parseCarats(value: string | null): number | null {
  if (!value) return null;
  const match = value.replace(",", ".").match(/\d+(\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Side-by-side rows for the "confirm it's the same stone" step. Only ever
 * advisory — a "differs" row warns, it never blocks linking, because the
 * item record is often the less precise of the two.
 */
export function compareItemToCertificate(item: ItemFacts, subject: CertificateSubject): ComparisonRow[] {
  const rows: ComparisonRow[] = [];

  const labVariety = [subject.variety, subject.species].filter(Boolean).join(" · ") || null;
  const itemGemTokens = withFamilies(tokens(item.gemstoneType));
  const labGemTokens = withFamilies(tokens([subject.variety, subject.species].filter(Boolean).join(" ")));
  rows.push({
    label: "Stone",
    itemValue: item.gemstoneType,
    labValue: labVariety,
    verdict:
      itemGemTokens.size === 0 || labGemTokens.size === 0
        ? "unknown"
        : overlaps(itemGemTokens, labGemTokens)
          ? "match"
          : "differs",
  });

  const labCarats = parseCarats(subject.weightCarats);
  const weightDiff = item.caratWeight !== null && labCarats !== null ? Math.abs(item.caratWeight - labCarats) : null;
  rows.push({
    label: "Weight",
    itemValue: item.caratWeight !== null ? `${item.caratWeight} ct` : null,
    labValue: subject.weightCarats ? `${subject.weightCarats} ct` : null,
    verdict: weightDiff === null ? "unknown" : weightDiff > WEIGHT_TOLERANCE_CT + 1e-9 ? "differs" : "match",
    note: weightDiff !== null && weightDiff > WEIGHT_TOLERANCE_CT + 1e-9 ? `${weightDiff.toFixed(2)} ct apart` : undefined,
  });

  const labShape = [subject.shape, subject.cut].filter(Boolean).join(" · ") || null;
  const itemCutTokens = tokens(item.cut);
  const labCutTokens = tokens([subject.shape, subject.cut].filter(Boolean).join(" "));
  rows.push({
    label: "Shape / cut",
    itemValue: item.cut,
    labValue: labShape,
    verdict:
      itemCutTokens.size === 0 || labCutTokens.size === 0
        ? "unknown"
        : overlaps(itemCutTokens, labCutTokens)
          ? "match"
          : "differs",
  });

  // Shown side by side for a person to judge, never marked as a mismatch: "royal blue" against
  // "vivid blue", or "Ceylon" against "Sri Lanka", is the same stone in other words.
  for (const [label, itemValue, labValue] of [
    ["Colour", item.color, subject.color],
    ["Measurements", item.dimensionsMm, subject.dimensionsMm],
    ["Origin", item.origin, subject.origin],
    ["Treatment", item.treatment, subject.treatment],
  ] as const) {
    if (label !== "Colour" && !itemValue && !labValue) continue;
    const same = itemValue && labValue && itemValue.trim().toLowerCase() === labValue.trim().toLowerCase();
    rows.push({ label, itemValue: itemValue ?? null, labValue, verdict: same ? "match" : "unknown" });
  }

  return rows;
}

/* ------------------------------------------------------------------ */
/* The public check: what anybody can ask about a printed certificate  */
/* ------------------------------------------------------------------ */

/** What a printed certificate leads to: the secret-looking code in its QR, or only its number. */
export type PrintedCode = { qr: string } | { number: string };

/** The code in the QR (GemLab: 128 random bits in base58 and a check letter). Never has a hyphen, which every number has. */
const QR_TOKEN = /^[1-9A-HJ-NP-Za-km-z]{16,40}$/;

/**
 * Reads what was scanned, pasted or typed. Only the code or the number is
 * taken out of a link, never its address: the question always goes to the
 * GemLab OS this server is set up for, whatever site a QR points to.
 */
export function readPrintedCode(input: string): PrintedCode | null {
  const typed = input.trim().slice(0, 500);
  const inLink = /^https?:\/\/[^/\s]+\/(?:[^?#\s]*\/)?verify\/(qr\/)?([^/?#\s]+)\/?(?:[?#]\S*)?$/i.exec(typed);
  if (inLink) {
    let part: string;
    try {
      part = decodeURIComponent(inLink[2]);
    } catch {
      return null;
    }
    if (inLink[1]) return QR_TOKEN.test(part) ? { qr: part } : null;
    const number = normalizeCertificateNumberInput(part);
    return number ? { number } : null;
  }
  if (QR_TOKEN.test(typed)) return { qr: typed };
  const number = normalizeCertificateNumberInput(typed);
  return number ? { number } : null;
}

/** A word or a number the answer may also leave out. */
const loose = (max: number) =>
  z.preprocess(
    (v) => (v === null || v === undefined ? null : String(v)),
    z.string().max(max).nullable().transform((v) => v?.trim() || null),
  ).optional().transform((v) => v ?? null);

const publicCheckSchema = z.object({
  status: z.enum(["VALID", "AMENDED", "SUPERSEDED", "REVOKED", "CANCELLED", "NOT_FOUND"]),
  certificateNumber: certificateNumberSchema.nullish(),
  type: loose(60),
  issuedAt: z.preprocess((v) => v ?? null, optionalDate),
  laboratory: z.object({ name: text(200) }).nullish(),
  subject: z
    .object({ kind: z.string().max(40).nullish(), species: loose(200), variety: loose(200), color: loose(200), shape: loose(200), weightCarats: loose(40), itemType: loose(200), metalType: loose(200), grossWeightGrams: loose(40) })
    .nullish(),
  data: z.object({ originOpinion: loose(200), treatmentDisclosure: loose(300) }).nullish().catch(null),
});

export type PublicCheck = {
  certificateNumber: string;
  laboratoryName: string;
  status: CertificateStatus;
  /** Null when the lab withdrew it: then nothing else is said about it. */
  certificate: GemLabCertificate | null;
  /** A piece of jewellery's weight, which the lab's partner answer doesn't carry. */
  grossWeightG: number | null;
};

/** `undefined` = not an answer we understand; `null` = no lab on GemLab OS has issued it. */
export function parsePublicCheck(payload: unknown): PublicCheck | null | undefined {
  const result = publicCheckSchema.safeParse(payload);
  if (!result.success) return undefined;
  const { status, certificateNumber, type, issuedAt, laboratory, subject, data } = result.data;
  if (status === "NOT_FOUND") return null;
  if (!certificateNumber || !laboratory) return undefined;
  const gone = status === "REVOKED" || status === "CANCELLED";
  const kind = subject?.kind?.toUpperCase();
  if (!gone && (!type || (kind !== "GEMSTONE" && kind !== "JEWELLERY"))) return undefined;
  const mapped: CertificateStatus = gone ? "REVOKED" : status === "VALID" ? "ISSUED" : status;
  return {
    certificateNumber,
    laboratoryName: laboratory.name,
    status: mapped,
    grossWeightG: parseCarats(subject?.grossWeightGrams ?? null),
    certificate: gone
      ? null
      : {
          certificateNumber,
          type: type!,
          status: mapped,
          issuedAt,
          statusChangedAt: null,
          supersededByCertificateNumber: null,
          verificationUrlRaw: null,
          laboratoryName: laboratory.name,
          submissionId: null,
          subject: {
            kind: kind as ItemKind,
            species: subject!.species,
            variety: subject!.variety,
            color: subject!.color,
            shape: subject!.shape,
            cut: null,
            weightCarats: subject!.weightCarats,
            dimensionsMm: null,
            transparency: null,
            origin: data?.originOpinion ?? null,
            treatment: data?.treatmentDisclosure ?? null,
            description: [subject!.itemType, subject!.metalType].filter(Boolean).join(", ") || null,
          },
        },
  };
}

type FittingPiece = { category: string; gemstoneType: string | null; caratWeight: number | null; grossWeightG?: number | null };

/**
 * Can this certificate be about this piece? Null when nothing speaks against
 * it, otherwise what does. `proven`: the business got the certificate from its
 * own lab, so a weight nobody wrote down is not held against it.
 */
export function whyNotThisPiece(piece: FittingPiece, subject: CertificateSubject, { proven, grossWeightG = null }: { proven: boolean; grossWeightG?: number | null }): string | null {
  const isStone = piece.category === "LOOSE_STONE";
  if (subject.kind === "JEWELLERY") {
    if (isStone) return "The certificate is for a piece of jewellery, and this is a loose stone.";
    if (grossWeightG && piece.grossWeightG && Math.abs(grossWeightG - piece.grossWeightG) > 0.1 + 1e-9) return `The certificate says ${grossWeightG} g, and this piece says ${piece.grossWeightG} g.`;
    return null;
  }
  const lab = parseCarats(subject.weightCarats);
  if (piece.caratWeight === null) {
    if (!proven) return `Write the stone's weight on the piece first. The certificate says ${subject.weightCarats ?? "no weight"}${subject.weightCarats ? " ct" : ""}.`;
  } else if (lab === null) {
    if (!proven) return "The certificate says no weight, so we can't see that it is this stone.";
  } else if (Math.abs(lab - piece.caratWeight) > WEIGHT_TOLERANCE_CT + 1e-9) {
    // A ring's own certified stone is one of several on the piece: the lab's word is only checked against a loose one.
    if (isStone || !proven) return `The certificate says ${subject.weightCarats} ct, and this piece says ${piece.caratWeight} ct.`;
  }
  const ours = tokens(piece.gemstoneType);
  const theirs = tokens([subject.variety, subject.species].filter(Boolean).join(" "));
  const another = ours.size > 0 && theirs.size > 0 && (!overlaps(withFamilies(ours), withFamilies(theirs)) || anotherTradeName(ours, theirs));
  if (!proven && another) return `The certificate says ${subject.variety ?? subject.species}, and this piece says ${piece.gemstoneType}.`;
  return null;
}
