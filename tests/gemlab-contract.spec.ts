import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  compareItemToCertificate,
  normalizeCertificateNumberInput,
  parseCertificate,
  parseCertificateStatusResponse,
  parseMe,
  parseSubmission,
  parseSubmissionListResponse,
  safeVerificationUrl,
} from "../src/lib/gemlabContract";

/**
 * The ERP's reading of the Partner API, checked against responses captured
 * from the real GemLab server (tests/fixtures/gemlab-partner-api — recorded
 * from a development run; they hold no key). No browser, no server, no
 * database: this runs anywhere, including CI.
 *
 * If GemLab changes a response shape, this is the test that says so.
 */

const sample = (name: string): unknown =>
  JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "gemlab-partner-api", name), "utf8"));

const PRODUCTION = { apiBaseUrl: "https://api.gemlab.baza-boutique.com", extraHosts: "", allowLocalHttp: false };

test.describe("real Partner API responses are understood", () => {
  test("GET /me", () => {
    const me = parseMe(sample("01-get-me.json"));
    expect(me).not.toBeNull();
    expect(me!.laboratoryName).toBe("Gem Research Lab Ceylon");
    expect(me!.scopes).toEqual(
      expect.arrayContaining(["partner:ping", "partner:certificates:read", "partner:submissions:write", "partner:submissions:read"]),
    );
  });

  test("a certification request through its life: requested, repeated, received, rejected", () => {
    const created = parseSubmission(sample("02-post-submissions.201.json"));
    expect(created).toMatchObject({ status: "REQUESTED", externalReference: "INV-LIVE-MXZY7HM5", sampleNumber: null, certificateNumbers: [] });

    // Sending the same request again returns the same one — that's what makes a double click harmless.
    const repeated = parseSubmission(sample("03-post-submissions-repeat.200.json"));
    expect(repeated!.id).toBe(created!.id);

    const received = parseSubmission(sample("04-get-submission-received.json"));
    expect(received!.status).toBe("RECEIVED");
    expect(received!.sampleNumber).toBeTruthy();

    const rejected = parseSubmission(sample("13-get-submission-rejected.json"));
    expect(rejected!.status).toBe("REJECTED");
    expect(rejected!.rejectionReason).toBeTruthy();
  });

  test("GET /submissions (the scheduled refresh's poll)", () => {
    for (const name of ["06-get-submissions-poll-certified.json", "12-get-submissions-after-revocation.json"]) {
      const list = parseSubmissionListResponse(sample(name));
      expect(list, name).not.toBeNull();
      expect(list!.malformed).toBe(0);
      expect(list!.nextCursor).toBeNull();
      expect(list!.submissions[0]).toMatchObject({ status: "CERTIFIED", certificateNumbers: ["GRL-2026-000003"] });
    }
  });

  test("GET /certificates/{number}, issued and revoked", () => {
    const issued = parseCertificate(sample("07-get-certificate.json"));
    expect(issued).toMatchObject({ certificateNumber: "GRL-2026-000003", status: "ISSUED", type: "GEMSTONE_IDENTIFICATION" });
    expect(issued!.subject.weightCarats).toBe("1.09");
    expect(issued!.issuedAt).toBeInstanceOf(Date);

    const revoked = parseCertificate(sample("11-get-certificate-revoked.json"));
    expect(revoked!.status).toBe("REVOKED");
    expect(revoked!.statusChangedAt!.getTime()).toBeGreaterThan(revoked!.issuedAt!.getTime());
  });

  test("POST /certificates/status", () => {
    const issued = parseCertificateStatusResponse(sample("09-post-certificates-status-issued.json"));
    expect(issued!.malformed).toBe(0);
    expect(issued!.certificates.map((c) => c.status)).toEqual(["ISSUED"]);
    const revoked = parseCertificateStatusResponse(sample("10-post-certificates-status-revoked.json"));
    expect(revoked!.certificates.map((c) => c.status)).toEqual(["REVOKED"]);
    expect(revoked!.notFound).toEqual([]);
  });

  test("error bodies are not mistaken for data", () => {
    for (const name of ["05-post-cancel-after-received.409.json", "08-get-certificate-not-found.404.json", "14-revoked-key.401.json"]) {
      const body = sample(name);
      expect(parseCertificate(body), name).toBeNull();
      expect(parseSubmission(body), name).toBeNull();
      expect(parseMe(body), name).toBeNull();
    }
  });
});

test.describe("the lab is not trusted with what becomes a link", () => {
  const certificate = () => parseCertificate(sample("07-get-certificate.json"))!;

  test("a development lab's http://localhost link is kept in development only", () => {
    const raw = certificate().verificationUrlRaw; // http://localhost:3000/verify/…
    expect(safeVerificationUrl(raw, { apiBaseUrl: "http://localhost:4000", extraHosts: "", allowLocalHttp: true })).toBe(raw);
    expect(safeVerificationUrl(raw, { apiBaseUrl: "http://localhost:4000", extraHosts: "", allowLocalHttp: false })).toBeNull();
    expect(safeVerificationUrl(raw, PRODUCTION)).toBeNull();
  });

  test("only https on the lab's own host family (or a host named in GEMLAB_VERIFY_HOSTS)", () => {
    const ok = "https://gemlab.baza-boutique.com/verify/GRL-2026-000003";
    expect(safeVerificationUrl(ok, PRODUCTION)).toBe(ok);
    expect(safeVerificationUrl("https://api.gemlab.baza-boutique.com/verify/x", PRODUCTION)).not.toBeNull();
    expect(safeVerificationUrl("https://verify.grl.example/x", PRODUCTION)).toBeNull();
    expect(safeVerificationUrl("https://verify.grl.example/x", { ...PRODUCTION, extraHosts: "verify.grl.example" })).not.toBeNull();

    for (const bad of [
      "http://gemlab.baza-boutique.com/verify/x", // not https
      "https://gemlab.baza-boutique.com.evil.example/verify/x", // look-alike suffix
      "https://evil.example/?next=gemlab.baza-boutique.com",
      "https://user:pass@gemlab.baza-boutique.com/verify/x", // credentials in the address
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "//gemlab.baza-boutique.com/verify/x",
      "/verify/x",
      "",
    ]) {
      expect(safeVerificationUrl(bad, PRODUCTION), bad).toBeNull();
    }
    expect(safeVerificationUrl(null, PRODUCTION)).toBeNull();
  });

  test("a certificate number is a certificate number, not a path", () => {
    // Trimmed, nothing else: the lab matches case-insensitively and answers with its own spelling, which is what gets stored.
    expect(normalizeCertificateNumberInput("  grl-2026-000003 ")).toBe("grl-2026-000003");
    // Spaces picked up while copying are dropped rather than refused.
    expect(normalizeCertificateNumberInput("GRL-2026- 000003")).toBe("GRL-2026-000003");
    for (const bad of ["", " ", "../../me", "a//b", "-GRL", "GRL-2026-000003?x=1", "GRL-2026#1", "a".repeat(80), "<b>", "x"]) {
      expect(normalizeCertificateNumberInput(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

test.describe("comparing an item with a certificate", () => {
  const subject = () => parseCertificate(sample("07-get-certificate.json"))!.subject; // 1.09 ct padparadscha, cushion
  const verdicts = (rows: ReturnType<typeof compareItemToCertificate>) => Object.fromEntries(rows.map((r) => [r.label, r.verdict]));

  test("the same stone, described the way a shop would", () => {
    expect(verdicts(compareItemToCertificate({ gemstoneType: "Padparadscha sapphire", caratWeight: 1.09, cut: "Cushion" }, subject()))).toMatchObject({
      Stone: "match",
      Weight: "match",
      "Shape / cut": "match",
    });
    // A scale that reads a hundredth of a carat differently is not a different stone.
    expect(verdicts(compareItemToCertificate({ gemstoneType: "Sapphire", caratWeight: 1.1, cut: "cushion" }, subject())).Weight).toBe("match");
  });

  test("a different stone is flagged", () => {
    const v = verdicts(compareItemToCertificate({ gemstoneType: "Emerald", caratWeight: 1.5, cut: "Round" }, subject()));
    expect(v).toMatchObject({ Stone: "differs", Weight: "differs", "Shape / cut": "differs" });
  });

  test("missing details can't be compared — and aren't called a mismatch", () => {
    const v = verdicts(compareItemToCertificate({ gemstoneType: null, caratWeight: null, cut: null }, subject()));
    expect(Object.values(v)).not.toContain("differs");
  });
});
