/**
 * Stands in for Google when testing the nightly Drive backup, so no real
 * account is needed. Load it into the app, then run tests/drive-backup.spec.ts:
 *
 *   NODE_OPTIONS="--require ./scripts/fake-google-drive.cjs" GOOGLE_CLIENT_ID=x GOOGLE_CLIENT_SECRET=x \
 *     GOOGLE_DRIVE_REDIRECT_URI=http://localhost:3000/x CRON_TOKEN=<any value> npm run start
 *
 * The saved refresh token decides the answer: "revoked", "full" or "offline"; anything else works.
 * Local testing only. It never forwards anything to Google.
 */
const real = globalThis.fetch;
const json = (status, body) => new Response(JSON.stringify(body, null, 2), { status, headers: { "Content-Type": "application/json" } });

globalThis.fetch = async function fakeGoogle(input, init) {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.hostname === "oauth2.googleapis.com") {
    if (url.pathname === "/revoke") return json(200, {});
    const token = new URLSearchParams(String(init?.body ?? "")).get("refresh_token");
    if (token === "revoked") return json(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
    if (token === "offline") throw new TypeError("fetch failed");
    return json(200, { access_token: token, expires_in: 3599 });
  }
  if (url.hostname === "www.googleapis.com") {
    if (!url.pathname.startsWith("/upload/")) return json(200, { files: [] });
    if (new Headers(init?.headers).get("authorization") === "Bearer full") {
      return json(403, { error: { errors: [{ reason: "storageQuotaExceeded" }] } });
    }
    return json(200, { id: "fake-file" });
  }
  return real(input, init);
};
