import "server-only";
import {
  SUBMISSION_ID_PATTERN,
  normalizeCertificateNumberInput,
  parseCertificate,
  parseCertificateStatusResponse,
  parseMe,
  parsePublicCheck,
  parseSubmission,
  parseSubmissionListResponse,
  type GemLabCertificate,
  type GemLabMe,
  type GemLabSubmissionRecord,
  type ItemKind,
  type PrintedCode,
  type PublicCheck,
} from "./gemlabContract";

/**
 * Typed HTTP client for GemLab's Partner API (contract v1, see
 * docs/gemlab-integration.md). One function per contract call; every
 * response is validated in gemlabContract.ts before it leaves this file.
 *
 * Security properties this file is responsible for:
 *  - the base URL comes from GEMLAB_API_BASE_URL only — never from a
 *    request, a form field or a stored row — and every path segment built
 *    from input is pattern-checked and encoded, so there is no way to steer
 *    a request to another host or path (no SSRF);
 *  - the API key only ever travels in the Authorization header; it is never
 *    put in a URL, never logged, and no error thrown from here contains it
 *    (GemLabApiError carries a kind, a status and a fixed message — not the
 *    upstream body, which is not ours to trust or to show);
 *  - redirects are not followed (a redirect would re-send the key wherever
 *    the response pointed);
 *  - every call has a timeout and a small, bounded number of retries.
 */

export type GemLabErrorKind =
  | "not_configured" // GEMLAB_API_BASE_URL isn't set on this server
  | "unauthorized" // 401 — the key is missing/invalid/revoked
  | "forbidden" // 403 — the key lacks the access this call needs
  | "not_found" // 404 — doesn't exist (or belongs to another lab; indistinguishable by design)
  | "conflict" // 409
  | "invalid" // 400/422 — the lab refused what we sent
  | "rate_limited" // 429 after retries
  | "unavailable" // network error, timeout, 5xx after retries
  | "malformed"; // 2xx, but the body isn't what the contract says

export class GemLabApiError extends Error {
  constructor(
    public readonly kind: GemLabErrorKind,
    public readonly status: number | null,
    /** Seconds the lab asked us to wait (429 with Retry-After), when it said. */
    public readonly retryAfterSeconds: number | null = null,
  ) {
    super(`GemLab request failed (${kind}${status ? ` ${status}` : ""})`);
    this.name = "GemLabApiError";
  }
}

export function gemLabApiConfigured(): boolean {
  return Boolean(process.env.GEMLAB_API_BASE_URL);
}

function baseUrl(part: "partner" | "public"): string {
  const base = process.env.GEMLAB_API_BASE_URL;
  if (!base) throw new GemLabApiError("not_configured", null);
  let parsed: URL;
  try {
    parsed = new URL(base);
  } catch {
    throw new GemLabApiError("not_configured", null);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new GemLabApiError("not_configured", null);
  return `${base.replace(/\/+$/, "")}/api/v1/${part}`;
}

export type CallOptions = {
  /** Per-attempt timeout. */
  timeoutMs?: number;
  /** Extra attempts after the first, for network errors / 5xx / 429. */
  retries?: number;
  /** Upper bound on any single backoff wait — keeps an interactive request from hanging on a long Retry-After. */
  maxBackoffMs?: number;
};

/** A person is waiting: fail fast. */
export const INTERACTIVE: Required<CallOptions> = { timeoutMs: 8_000, retries: 1, maxBackoffMs: 1_500 };
/** The scheduled refresh: more patient, still bounded. */
export const BACKGROUND: Required<CallOptions> = { timeoutMs: 15_000, retries: 3, maxBackoffMs: 20_000 };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function retryAfterSeconds(res: Response): number | null {
  const header = res.headers.get("retry-after");
  if (!header) return null;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds, 3600) : null;
}

type RequestSpec = {
  method: "GET" | "POST";
  path: string;
  query?: Record<string, string>;
  body?: unknown;
};

/** `apiKey` null: the public check, which is asked without one and never sees a key. */
async function request(apiKey: string | null, spec: RequestSpec, options: CallOptions = {}): Promise<unknown> {
  const { timeoutMs, retries, maxBackoffMs } = { ...INTERACTIVE, ...options };
  const url = new URL(baseUrl(apiKey === null ? "public" : "partner") + spec.path);
  for (const [key, value] of Object.entries(spec.query ?? {})) url.searchParams.set(key, value);

  let lastError: GemLabApiError = new GemLabApiError("unavailable", null);

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      const wanted =
        lastError.retryAfterSeconds !== null ? lastError.retryAfterSeconds * 1000 : 400 * 2 ** (attempt - 1);
      await sleep(Math.min(wanted, maxBackoffMs));
    }

    let res: Response;
    try {
      res = await fetch(url, {
        method: spec.method,
        headers: {
          ...(apiKey === null ? {} : { Authorization: `ApiKey ${apiKey}` }),
          Accept: "application/json",
          ...(spec.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: spec.body !== undefined ? JSON.stringify(spec.body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "manual",
        cache: "no-store",
      });
    } catch {
      // Timeout, DNS failure, connection refused… — deliberately not logged
      // with the error object: nothing useful in it, and nothing here should
      // ever get near printing request headers.
      lastError = new GemLabApiError("unavailable", null);
      continue;
    }

    if (res.status === 429) {
      lastError = new GemLabApiError("rate_limited", 429, retryAfterSeconds(res));
      continue;
    }
    if (res.status >= 500) {
      lastError = new GemLabApiError("unavailable", res.status);
      continue;
    }
    if (res.status === 401) throw new GemLabApiError("unauthorized", 401);
    if (res.status === 403) throw new GemLabApiError("forbidden", 403);
    if (res.status === 404) throw new GemLabApiError("not_found", 404);
    if (res.status === 409) throw new GemLabApiError("conflict", 409);
    if (res.status === 400 || res.status === 422) throw new GemLabApiError("invalid", res.status);
    // Includes 3xx: we don't follow redirects, so one is simply a wrong answer.
    if (res.status < 200 || res.status >= 300) throw new GemLabApiError("malformed", res.status);

    try {
      return await res.json();
    } catch {
      throw new GemLabApiError("malformed", res.status);
    }
  }

  throw lastError;
}

function malformed(): never {
  throw new GemLabApiError("malformed", 200);
}

/** GET /me — which laboratory this key belongs to and what it's allowed to do. */
export async function getMe(apiKey: string, options?: CallOptions): Promise<GemLabMe> {
  return parseMe(await request(apiKey, { method: "GET", path: "/me" }, options)) ?? malformed();
}

/** GET /certificates/{number} — throws GemLabApiError("not_found") when the lab has no such (visible) certificate. */
export async function getCertificate(
  apiKey: string,
  certificateNumber: string,
  options?: CallOptions,
): Promise<GemLabCertificate> {
  const number = normalizeCertificateNumberInput(certificateNumber);
  if (!number) throw new GemLabApiError("not_found", null);
  const certificate =
    parseCertificate(
      await request(apiKey, { method: "GET", path: `/certificates/${encodeURIComponent(number)}` }, options),
    ) ?? malformed();
  // The lab matches case-insensitively; anything else coming back means we
  // were handed a different certificate than the one asked for.
  if (certificate.certificateNumber.toLowerCase() !== number.toLowerCase()) malformed();
  return certificate;
}

/**
 * GemLab OS's public check, the same one anybody's phone opens from the QR on
 * a certificate: which lab issued it, and does it still stand? Null when no lab
 * there knows it.
 */
export async function checkPrintedCertificate(code: PrintedCode, options?: CallOptions): Promise<PublicCheck | null> {
  const path = "qr" in code ? `/verify/qr/${encodeURIComponent(code.qr)}` : `/verify/${encodeURIComponent(code.number)}`;
  let found: PublicCheck | null | undefined;
  try {
    found = parsePublicCheck(await request(null, { method: "GET", path }, options));
  } catch (err) {
    if (err instanceof GemLabApiError && err.kind === "not_found") return null;
    throw err;
  }
  if (found === undefined) malformed();
  if (found && "number" in code && found.certificateNumber.toLowerCase() !== code.number.toLowerCase()) malformed();
  return found;
}

export const STATUS_BATCH_SIZE = 100;

/** POST /certificates/status — up to 100 numbers per call (the caller batches). */
export async function getCertificateStatuses(
  apiKey: string,
  certificateNumbers: string[],
  options?: CallOptions,
): Promise<{ certificates: GemLabCertificate[]; notFound: string[]; malformed: number }> {
  if (certificateNumbers.length === 0) return { certificates: [], notFound: [], malformed: 0 };
  if (certificateNumbers.length > STATUS_BATCH_SIZE) throw new Error("Too many certificate numbers for one call");
  const parsed =
    parseCertificateStatusResponse(
      await request(apiKey, { method: "POST", path: "/certificates/status", body: { certificateNumbers } }, options),
    ) ?? malformed();
  // Only keep answers to questions we actually asked.
  const asked = new Set(certificateNumbers.map((n) => n.toLowerCase()));
  return {
    certificates: parsed.certificates.filter((c) => asked.has(c.certificateNumber.toLowerCase())),
    notFound: parsed.notFound.filter((n) => asked.has(n.toLowerCase())),
    malformed: parsed.malformed,
  };
}

export type CreateSubmissionInput = {
  externalReference: string;
  itemKind: ItemKind;
  requestedCertificateType: string;
  description: string;
  declared?: { species: string | null; variety: string | null; weightCarats: string | null; color: string | null; shape: string | null };
  notes?: string | null;
};

/**
 * POST /submissions. The lab treats this as idempotent on externalReference
 * while a request for it is still open (it returns the existing one), which
 * is what makes a retry after a timeout safe here.
 */
export async function createSubmission(
  apiKey: string,
  input: CreateSubmissionInput,
  options?: CallOptions,
): Promise<GemLabSubmissionRecord> {
  const submission =
    parseSubmission(await request(apiKey, { method: "POST", path: "/submissions", body: input }, options)) ??
    malformed();
  if (submission.externalReference !== input.externalReference) malformed();
  return submission;
}

function submissionPath(id: string, suffix = ""): string {
  if (!SUBMISSION_ID_PATTERN.test(id)) throw new GemLabApiError("not_found", null);
  return `/submissions/${encodeURIComponent(id)}${suffix}`;
}

/** GET /submissions/{id} */
export async function getSubmission(apiKey: string, id: string, options?: CallOptions): Promise<GemLabSubmissionRecord> {
  const submission =
    parseSubmission(await request(apiKey, { method: "GET", path: submissionPath(id) }, options)) ?? malformed();
  if (submission.id !== id) malformed();
  return submission;
}

/** GET /submissions?updatedSince=&limit=&cursor= — one page, oldest change first. */
export async function listSubmissions(
  apiKey: string,
  params: { updatedSince?: Date | null; cursor?: string | null; limit?: number },
  options?: CallOptions,
): Promise<{ submissions: GemLabSubmissionRecord[]; nextCursor: string | null; malformed: number }> {
  const query: Record<string, string> = { limit: String(Math.min(Math.max(params.limit ?? 100, 1), 100)) };
  if (params.updatedSince) query.updatedSince = params.updatedSince.toISOString();
  if (params.cursor) query.cursor = params.cursor;
  return (
    parseSubmissionListResponse(await request(apiKey, { method: "GET", path: "/submissions", query }, options)) ??
    malformed()
  );
}

/** POST /submissions/{id}/cancel — throws GemLabApiError("conflict") when the lab has already received it. */
export async function cancelSubmission(apiKey: string, id: string, options?: CallOptions): Promise<GemLabSubmissionRecord> {
  const submission =
    parseSubmission(await request(apiKey, { method: "POST", path: submissionPath(id, "/cancel") }, options)) ??
    malformed();
  if (submission.id !== id) malformed();
  return submission;
}
