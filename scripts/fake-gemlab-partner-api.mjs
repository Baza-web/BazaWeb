#!/usr/bin/env node
/**
 * A small, in-memory stand-in for GemLab's Partner API (contract v1 — see
 * docs/gemlab-integration.md), for developing and testing the ERP side
 * without the real GemLab running. DEVELOPMENT/TEST ONLY: it is not part of
 * the app, is never imported by it, and is not copied into the Docker image
 * as anything that runs.
 *
 *   node scripts/fake-gemlab-partner-api.mjs            # listens on :4610
 *   PORT=4999 node scripts/fake-gemlab-partner-api.mjs
 *
 * Then point the ERP's dev server at it:
 *
 *   GEMLAB_API_BASE_URL=http://localhost:4610 \
 *   GEMLAB_VERIFY_HOSTS=gemlab.baza-boutique.com npm run dev
 *
 * and paste one of the keys below into Settings → GemLab certification.
 * None of these are real credentials — they only mean anything to this
 * script.
 *
 *   fake-grl-key-full-access        every access the contract defines
 *   fake-grl-key-certificates-only  can look certificates up, can't send requests
 *   fake-grl-key-ping-only          can only say hello (GET /me)
 *   fake-grl-key-second-business    every access, for a second business at the same lab
 *   fake-otherlab-key-full-access   a key for a DIFFERENT laboratory
 *
 * Besides the contract's own routes (/api/v1/partner/…) there is a control
 * surface under /__control/… that plays the part of the lab's staff and of
 * things going wrong:
 *
 *   POST /__control/reset
 *   GET  /__control/state
 *   GET  /__control/qr/{number}                       → { url }: what the QR printed on that certificate opens
 *   POST /__control/submissions/{id}/receive          → RECEIVED, sample number assigned
 *   POST /__control/submissions/{id}/certify          → CERTIFIED, a certificate is issued  (body: { type?, subject? })
 *   POST /__control/submissions/{id}/reject           → REJECTED   (body: { reason })
 *   POST /__control/certificates/{number}/revoke      → REVOKED
 *   POST /__control/certificates/{number}/amend       → AMENDED
 *   POST /__control/certificates/{number}/supersede   → SUPERSEDED, a replacement is issued
 *   POST /__control/certificates/{number}/withdraw    → no longer returned at all (404 / notFound)
 *   POST /__control/keys/{key}/revoke                 → that key now gets 401
 *   POST /__control/failure  body { mode: "none" | "down" | "rate-limit" | "garbage" | "slow", count?, retryAfter?, delayMs? }
 *        "down" → 503, "rate-limit" → 429 (+ Retry-After), "garbage" → 200 with a body that
 *        breaks the contract, "slow" → answers after delayMs. `count` limits it to the next N
 *        partner requests (omit for "until changed").
 */
import http from "node:http";
import { randomBytes } from "node:crypto";

const PORT = Number(process.env.PORT ?? 4610);
const VERIFY_BASE = (process.env.FAKE_VERIFY_BASE ?? "https://gemlab.baza-boutique.com/verify").replace(/\/+$/, "");
const RATE_LIMIT_PER_MINUTE = Number(process.env.FAKE_RATE_LIMIT ?? 60);
const MAX_BODY_BYTES = 64 * 1024;

const ALL_SCOPES = ["partner:ping", "partner:certificates:read", "partner:submissions:write", "partner:submissions:read"];
const CERT_TYPES = ["GEMSTONE_IDENTIFICATION", "DIAMOND_GRADING", "COLORED_STONE_ORIGIN", "JEWELLERY_APPRAISAL", "PEARL_IDENTIFICATION"];
const ITEM_KINDS = ["GEMSTONE", "JEWELLERY"];
const DECLARED_KEYS = ["species", "variety", "weightCarats", "color", "shape"];

const LABS = {
  lab_grl: { id: "lab_grl", name: "Gem Research Lab Ceylon", prefix: "GRL" },
  lab_other: { id: "lab_other", name: "Another Gem Laboratory", prefix: "OTH" },
};

let state;

function subject(overrides = {}) {
  return {
    kind: "GEMSTONE",
    species: "Natural corundum",
    variety: "Sapphire",
    color: "Blue",
    shape: "Oval",
    cut: "Mixed cut",
    weightCarats: "2.01",
    dimensionsMm: "8.10 x 6.20 x 4.10",
    transparency: "Transparent",
    origin: "Not requested",
    treatment: "No indication of heating",
    description: "A loose faceted gemstone",
    ...overrides,
  };
}

function reset() {
  const issued = "2026-12-01T06:10:00.000Z";
  const cert = (labId, certificateNumber, extra = {}) => ({
    labId,
    certificateNumber,
    type: "GEMSTONE_IDENTIFICATION",
    status: "ISSUED",
    issuedAt: issued,
    statusChangedAt: issued,
    supersededByCertificateNumber: null,
    verificationUrl: `${VERIFY_BASE}/${certificateNumber}`,
    laboratoryName: LABS[labId].name,
    subject: subject(),
    submissionId: null,
    withdrawn: false,
    ...extra,
  });

  state = {
    keys: {
      "fake-grl-key-full-access": { labId: "lab_grl", scopes: [...ALL_SCOPES], name: "Fake ERP key (full access)", revoked: false },
      "fake-grl-key-certificates-only": {
        labId: "lab_grl",
        scopes: ["partner:ping", "partner:certificates:read"],
        name: "Fake ERP key (certificates only)",
        revoked: false,
      },
      "fake-grl-key-ping-only": { labId: "lab_grl", scopes: ["partner:ping"], name: "Fake ERP key (ping only)", revoked: false },
      // A second customer of the same lab. This fake keeps requests per LAB, not per key, so this key is also
      // handed the first business's requests — the ERP has to ignore them on its own (tests/gemlab-tenant-leak.spec.ts).
      "fake-grl-key-second-business": { labId: "lab_grl", scopes: [...ALL_SCOPES], name: "Fake ERP key (second business)", revoked: false },
      "fake-otherlab-key-full-access": { labId: "lab_other", scopes: [...ALL_SCOPES], name: "Fake key for another lab", revoked: false },
    },
    certificates: [
      // The contract's own sample certificate.
      cert("lab_grl", "GRL-2026-000005", {
        issuedAt: "2026-12-23T06:10:00.000Z",
        statusChangedAt: "2026-12-23T06:10:00.000Z",
        subject: subject({
          variety: "Padparadscha",
          color: "Orangish pink",
          shape: "Cushion",
          cut: "Modified brilliant cut",
          weightCarats: "1.09",
          dimensionsMm: "8.31 x 5.24 x 5.33",
          treatment: "Indication of heating",
        }),
      }),
      cert("lab_grl", "GRL-2026-000006"),
      cert("lab_grl", "GRL-2026-000007", {
        type: "COLORED_STONE_ORIGIN",
        subject: subject({ variety: "Ruby", color: "Red", weightCarats: "1.52", origin: "Sri Lanka (Ceylon)" }),
      }),
      cert("lab_grl", "GRL-2026-000008", { status: "REVOKED", statusChangedAt: "2026-12-10T09:00:00.000Z" }),
      // Deliberately hostile/broken data, to prove the ERP doesn't trust what it's given:
      cert("lab_grl", "GRL-2026-000009", { verificationUrl: "https://evil.example/verify/GRL-2026-000009" }),
      cert("lab_grl", "GRL-2026-000010", { verificationUrl: "javascript:alert(document.domain)" }),
      cert("lab_grl", "GRL-2026-000011", {
        subject: subject({ variety: '<img src=x onerror="alert(1)">', description: "<script>alert(1)</script>" }),
      }),
      cert("lab_grl", "GRL-2026-000012", { status: "SOMETHING_NEW" }),
      // Belongs to a different laboratory: a GRL key must get a plain 404 for it.
      cert("lab_other", "OTH-2026-000001"),
    ],
    submissions: [],
    counters: { lab_grl: { cert: 100, sample: 40 }, lab_other: { cert: 100, sample: 40 } },
    failure: { mode: "none", remaining: null, retryAfter: null, delayMs: 0 },
    hits: {}, // key → timestamps (ms) within the last minute
    requestLog: [],
  };
}
reset();

function publicCertificate(c) {
  const { labId: _labId, withdrawn: _withdrawn, ...rest } = c;
  return rest;
}

function publicSubmission(s) {
  const { labId: _labId, ...rest } = s;
  return rest;
}

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
  res.end(payload);
}

const ERROR_NAMES = { 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 409: "Conflict", 413: "Payload Too Large", 422: "Unprocessable Entity", 429: "Too Many Requests", 503: "Service Unavailable" };

function fail(res, statusCode, message, headers) {
  send(res, statusCode, { statusCode, error: ERROR_NAMES[statusCode] ?? "Error", message }, headers);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("too large"), { tooLarge: true }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve(undefined);
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error("bad json"), { badJson: true }));
      }
    });
    req.on("error", reject);
  });
}

const nowIso = () => new Date().toISOString();

function nextNumber(labId, kind) {
  const lab = LABS[labId];
  const n = ++state.counters[labId][kind];
  return kind === "cert" ? `${lab.prefix}-2026-${String(n).padStart(6, "0")}` : `S-${lab.prefix}-${String(n).padStart(5, "0")}`;
}

function findCertificate(labId, number) {
  const wanted = String(number).trim().toLowerCase();
  // Another lab's certificate, a withdrawn one and a missing one are all the same answer.
  return state.certificates.find((c) => c.labId === labId && !c.withdrawn && c.certificateNumber.toLowerCase() === wanted) ?? null;
}

/* ----------------------------- partner API ----------------------------- */

function authenticate(req, res, scope) {
  const header = req.headers.authorization ?? "";
  const match = /^ApiKey (.+)$/.exec(header);
  const key = match ? state.keys[match[1]] : null;
  if (!key || key.revoked) {
    fail(res, 401, "Missing, invalid or revoked API key");
    return null;
  }

  // 60 requests/minute per key.
  const now = Date.now();
  const hits = (state.hits[match[1]] ??= []);
  while (hits.length && hits[0] < now - 60_000) hits.shift();
  if (hits.length >= RATE_LIMIT_PER_MINUTE) {
    const retryAfter = Math.max(1, Math.ceil((hits[0] + 60_000 - now) / 1000));
    fail(res, 429, "Rate limit exceeded", { "Retry-After": String(retryAfter) });
    return null;
  }
  hits.push(now);

  if (!key.scopes.includes(scope)) {
    fail(res, 403, `This API key lacks the ${scope} scope`);
    return null;
  }
  return key;
}

function validateSubmissionBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Body must be a JSON object";
  const { externalReference, itemKind, requestedCertificateType, description, declared, notes } = body;
  if (typeof externalReference !== "string" || externalReference.length < 1 || externalReference.length > 64) return "externalReference is required (1-64 characters)";
  if (!ITEM_KINDS.includes(itemKind)) return "itemKind must be GEMSTONE or JEWELLERY";
  if (!CERT_TYPES.includes(requestedCertificateType)) return "requestedCertificateType is not a known certificate type";
  if (typeof description !== "string" || description.length < 1 || description.length > 500) return "description is required (at most 500 characters)";
  if (declared !== undefined && declared !== null) {
    if (typeof declared !== "object" || Array.isArray(declared)) return "declared must be an object";
    for (const [k, v] of Object.entries(declared)) {
      if (!DECLARED_KEYS.includes(k)) return `declared.${k} is not a known field`;
      if (v !== null && typeof v !== "string") return `declared.${k} must be a string or null`;
    }
  }
  if (notes !== undefined && notes !== null && (typeof notes !== "string" || notes.length > 1000)) return "notes must be at most 1000 characters";
  return null;
}

async function handlePartner(req, res, url) {
  const path = url.pathname.replace(/^\/api\/v1\/partner/, "") || "/";
  state.requestLog.push({ at: nowIso(), method: req.method, path });
  if (state.requestLog.length > 500) state.requestLog.shift();

  // Simulated trouble, before anything else — like a proxy in front of the API would behave.
  const failure = state.failure;
  if (failure.mode !== "none") {
    const applies = failure.remaining === null || failure.remaining > 0;
    if (applies) {
      if (failure.remaining !== null) failure.remaining--;
      if (failure.mode === "down") return fail(res, 503, "Service temporarily unavailable");
      if (failure.mode === "rate-limit") {
        return fail(res, 429, "Rate limit exceeded", failure.retryAfter !== null ? { "Retry-After": String(failure.retryAfter) } : {});
      }
      if (failure.mode === "garbage") return send(res, 200, { certificateNumber: 12345, status: ["nope"], laboratoryId: null, submissions: "no" });
      if (failure.mode === "slow") await new Promise((r) => setTimeout(r, failure.delayMs));
    }
  }

  let match;

  if (req.method === "GET" && path === "/me") {
    const key = authenticate(req, res, "partner:ping");
    if (!key) return;
    return send(res, 200, { laboratoryId: key.labId, laboratoryName: LABS[key.labId].name, scopes: key.scopes, credentialName: key.name });
  }

  if (req.method === "POST" && path === "/certificates/status") {
    const key = authenticate(req, res, "partner:certificates:read");
    if (!key) return;
    const body = await readBody(req);
    const numbers = body?.certificateNumbers;
    if (!Array.isArray(numbers) || numbers.length < 1 || numbers.length > 100 || numbers.some((n) => typeof n !== "string")) {
      return fail(res, 400, "certificateNumbers must be an array of 1-100 strings");
    }
    const certificates = [];
    const notFound = [];
    for (const n of numbers) {
      const found = findCertificate(key.labId, n);
      if (found) certificates.push(publicCertificate(found));
      else notFound.push(n);
    }
    return send(res, 200, { certificates, notFound });
  }

  if (req.method === "GET" && (match = /^\/certificates\/([^/]+)$/.exec(path))) {
    const key = authenticate(req, res, "partner:certificates:read");
    if (!key) return;
    const found = findCertificate(key.labId, decodeURIComponent(match[1]));
    if (!found) return fail(res, 404, "Certificate not found");
    return send(res, 200, publicCertificate(found));
  }

  if (req.method === "POST" && path === "/submissions") {
    const key = authenticate(req, res, "partner:submissions:write");
    if (!key) return;
    const body = await readBody(req);
    const problem = validateSubmissionBody(body);
    if (problem) return fail(res, 400, problem);

    const open = state.submissions.find(
      (s) => s.labId === key.labId && s.externalReference === body.externalReference && ["REQUESTED", "RECEIVED"].includes(s.status),
    );
    if (open) return send(res, 200, publicSubmission(open));

    const created = {
      labId: key.labId,
      id: `sub_${randomBytes(9).toString("hex")}`,
      externalReference: body.externalReference,
      status: "REQUESTED",
      itemKind: body.itemKind,
      requestedCertificateType: body.requestedCertificateType,
      description: body.description,
      declared: Object.fromEntries(DECLARED_KEYS.map((k) => [k, body.declared?.[k] ?? null])),
      notes: body.notes ?? null,
      sampleNumber: null,
      certificateNumbers: [],
      rejectionReason: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    state.submissions.push(created);
    return send(res, 201, publicSubmission(created));
  }

  if (req.method === "GET" && path === "/submissions") {
    const key = authenticate(req, res, "partner:submissions:read");
    if (!key) return;
    const limitRaw = url.searchParams.get("limit");
    const limit = limitRaw === null ? 50 : Number(limitRaw);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return fail(res, 400, "limit must be between 1 and 100");
    const sinceRaw = url.searchParams.get("updatedSince");
    const since = sinceRaw ? new Date(sinceRaw) : null;
    if (since && Number.isNaN(since.getTime())) return fail(res, 400, "updatedSince must be an ISO-8601 timestamp");
    const cursorRaw = url.searchParams.get("cursor");
    let offset = 0;
    if (cursorRaw) {
      offset = Number(Buffer.from(cursorRaw, "base64url").toString("utf8"));
      if (!Number.isInteger(offset) || offset < 0) return fail(res, 400, "cursor is not valid");
    }
    const all = state.submissions
      .filter((s) => s.labId === key.labId && (!since || new Date(s.updatedAt) >= since))
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    const page = all.slice(offset, offset + limit);
    const nextCursor = offset + limit < all.length ? Buffer.from(String(offset + limit)).toString("base64url") : null;
    return send(res, 200, { submissions: page.map(publicSubmission), nextCursor });
  }

  if (req.method === "GET" && (match = /^\/submissions\/([^/]+)$/.exec(path))) {
    const key = authenticate(req, res, "partner:submissions:read");
    if (!key) return;
    const found = state.submissions.find((s) => s.labId === key.labId && s.id === decodeURIComponent(match[1]));
    if (!found) return fail(res, 404, "Submission not found");
    return send(res, 200, publicSubmission(found));
  }

  if (req.method === "POST" && (match = /^\/submissions\/([^/]+)\/cancel$/.exec(path))) {
    const key = authenticate(req, res, "partner:submissions:write");
    if (!key) return;
    const found = state.submissions.find((s) => s.labId === key.labId && s.id === decodeURIComponent(match[1]));
    if (!found) return fail(res, 404, "Submission not found");
    if (found.status !== "REQUESTED") return fail(res, 409, "Only a submission that is still REQUESTED can be cancelled");
    found.status = "CANCELLED";
    found.updatedAt = nowIso();
    return send(res, 200, publicSubmission(found));
  }

  return fail(res, 404, "Not found");
}

/* ------------------------------ control ------------------------------ */

/* ------------------------- the lab's open check ------------------------- */

/** What the QR on the paper leads to, no key asked. A made-up code per certificate, the same on every start. */
const qrToken = (number) => `Fake${number.replace(/[^A-Za-z0-9]/g, "")}${"x".repeat(18)}`.slice(0, 22).replace(/[0OIl]/g, "z");

/** GET /api/v1/public/verify/{number} and /verify/qr/{token}, as GEM LABS answers them (public-verify.service.ts). */
function handlePublic(req, res, url) {
  if (state.failure.mode !== "none") return fail(res, 503, "Service temporarily unavailable");
  const match = /^\/api\/v1\/public\/verify\/(qr\/)?([^/]+)$/.exec(url.pathname);
  if (req.method !== "GET" || !match) return fail(res, 404, "Not found");
  const asked = decodeURIComponent(match[2]);
  const c = state.certificates.find((one) => !one.withdrawn && (match[1] ? qrToken(one.certificateNumber) : one.certificateNumber) === asked);
  if (!c) return send(res, 200, { status: "NOT_FOUND" });
  const laboratory = { name: c.laboratoryName, logoUrl: null, primaryColor: null, country: "LK" };
  if (c.status === "REVOKED") return send(res, 200, { status: "REVOKED", certificateNumber: c.certificateNumber, laboratory, revokedAt: c.statusChangedAt });
  const s = c.subject;
  return send(res, 200, {
    status: c.status === "ISSUED" ? "VALID" : c.status,
    certificateNumber: c.certificateNumber,
    type: c.type,
    issuedAt: c.issuedAt,
    laboratory,
    subject: { kind: "gemstone", species: s.species, variety: s.variety, color: s.color, shape: s.shape, weightCarats: Number(s.weightCarats), quantity: 1, isMatchedSet: false },
    data: { originOpinion: s.origin, treatmentDisclosure: s.treatment },
    photos: [],
  });
}

async function handleControl(req, res, url) {
  const printed = /^\/__control\/qr\/([^/]+)$/.exec(url.pathname);
  if (printed) return send(res, 200, { url: `${VERIFY_BASE}/qr/${qrToken(decodeURIComponent(printed[1]))}` });
  const path = url.pathname.replace(/^\/__control/, "");
  let match;

  if (req.method === "GET" && path === "/state") {
    return send(res, 200, {
      failure: state.failure,
      certificates: state.certificates,
      submissions: state.submissions,
      keys: Object.fromEntries(Object.entries(state.keys).map(([k, v]) => [k, { labId: v.labId, scopes: v.scopes, revoked: v.revoked }])),
      requestLog: state.requestLog,
    });
  }
  if (req.method !== "POST") return fail(res, 404, "Not found");
  const body = (await readBody(req)) ?? {};

  if (path === "/reset") {
    reset();
    return send(res, 200, { ok: true });
  }

  if (path === "/failure") {
    const mode = body.mode ?? "none";
    if (!["none", "down", "rate-limit", "garbage", "slow"].includes(mode)) return fail(res, 400, "Unknown failure mode");
    state.failure = {
      mode,
      remaining: Number.isInteger(body.count) ? body.count : null,
      retryAfter: Number.isFinite(body.retryAfter) ? body.retryAfter : null,
      delayMs: Number.isFinite(body.delayMs) ? body.delayMs : 0,
    };
    return send(res, 200, { ok: true, failure: state.failure });
  }

  if ((match = /^\/keys\/([^/]+)\/revoke$/.exec(path))) {
    const key = state.keys[decodeURIComponent(match[1])];
    if (!key) return fail(res, 404, "No such key");
    key.revoked = true;
    return send(res, 200, { ok: true });
  }

  if ((match = /^\/submissions\/([^/]+)\/(receive|certify|reject)$/.exec(path))) {
    const submission = state.submissions.find((s) => s.id === decodeURIComponent(match[1]));
    if (!submission) return fail(res, 404, "No such submission");
    const action = match[2];
    if (action === "receive") {
      if (submission.status !== "REQUESTED") return fail(res, 409, "Only a REQUESTED submission can be received");
      submission.status = "RECEIVED";
      submission.sampleNumber = nextNumber(submission.labId, "sample");
    } else if (action === "reject") {
      if (!["REQUESTED", "RECEIVED"].includes(submission.status)) return fail(res, 409, "Submission is already closed");
      submission.status = "REJECTED";
      submission.rejectionReason = typeof body.reason === "string" && body.reason ? body.reason : "The item could not be accepted for testing";
    } else {
      if (submission.status !== "RECEIVED") return fail(res, 409, "Only a RECEIVED submission can be certified");
      const certificateNumber = nextNumber(submission.labId, "cert");
      state.certificates.push({
        labId: submission.labId,
        certificateNumber,
        type: body.type ?? submission.requestedCertificateType,
        status: "ISSUED",
        issuedAt: nowIso(),
        statusChangedAt: nowIso(),
        supersededByCertificateNumber: null,
        verificationUrl: `${VERIFY_BASE}/${certificateNumber}`,
        laboratoryName: LABS[submission.labId].name,
        subject: subject({
          kind: submission.itemKind,
          variety: submission.declared.variety ?? "Sapphire",
          weightCarats: submission.declared.weightCarats ?? "2.01",
          shape: submission.declared.shape ?? "Oval",
          ...(body.subject ?? {}),
        }),
        submissionId: submission.id,
        withdrawn: false,
      });
      submission.status = "CERTIFIED";
      submission.certificateNumbers.push(certificateNumber);
    }
    submission.updatedAt = nowIso();
    return send(res, 200, publicSubmission(submission));
  }

  if ((match = /^\/certificates\/([^/]+)\/(revoke|amend|supersede|withdraw)$/.exec(path))) {
    const wanted = decodeURIComponent(match[1]).toLowerCase();
    const certificate = state.certificates.find((c) => c.certificateNumber.toLowerCase() === wanted);
    if (!certificate) return fail(res, 404, "No such certificate");
    const action = match[2];
    if (action === "withdraw") {
      certificate.withdrawn = true;
    } else if (action === "revoke") {
      certificate.status = "REVOKED";
    } else if (action === "amend") {
      certificate.status = "AMENDED";
    } else {
      const replacementNumber = nextNumber(certificate.labId, "cert");
      state.certificates.push({
        ...certificate,
        certificateNumber: replacementNumber,
        status: "ISSUED",
        issuedAt: nowIso(),
        statusChangedAt: nowIso(),
        supersededByCertificateNumber: null,
        verificationUrl: `${VERIFY_BASE}/${replacementNumber}`,
        subject: { ...certificate.subject },
      });
      certificate.status = "SUPERSEDED";
      certificate.supersededByCertificateNumber = replacementNumber;
    }
    certificate.statusChangedAt = nowIso();
    return send(res, 200, { ok: true, certificate });
  }

  return fail(res, 404, "Not found");
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  try {
    if (url.pathname.startsWith("/__control/")) return await handleControl(req, res, url);
    if (url.pathname.startsWith("/api/v1/public/verify/")) return handlePublic(req, res, url);
    if (url.pathname.startsWith("/api/v1/partner")) return await handlePartner(req, res, url);
    return fail(res, 404, "Not found");
  } catch (err) {
    if (err?.tooLarge) return fail(res, 413, "Body exceeds 64 KB");
    if (err?.badJson) return fail(res, 400, "Body is not valid JSON");
    console.error("fake GemLab Partner API: unexpected error", err);
    if (!res.headersSent) send(res, 500, { statusCode: 500, error: "Internal Server Error", message: "Unexpected error in the fake server" });
  }
});

server.listen(PORT, () => {
  console.log(`Fake GemLab Partner API (contract v1) listening on http://localhost:${PORT}/api/v1/partner`);
  console.log("Development/test only — the keys it accepts are listed at the top of this file.");
});
