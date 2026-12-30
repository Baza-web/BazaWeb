/** Fixed first-party origins for the public Aura group/partner enquiry form.
 * Do not derive this trust decision from Host, Referer, a suffix match, or an
 * input field. New domains have verified Vercel assignment; deployment/DNS
 * remains a separate operator-controlled release decision.
 */
const GROUP_ENQUIRY_ORIGINS = new Set([
  "https://aura.baza-boutique.com",
  "https://auralabos.tech",
  "https://www.auralabos.tech",
]);

export function isGroupEnquiryOrigin(origin: string | null): origin is string {
  return origin !== null && GROUP_ENQUIRY_ORIGINS.has(origin);
}

/** Echo only the exact allowlisted origin, never a wildcard or credentials. */
export function groupEnquiryHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { "Cache-Control": "no-store", Vary: "Origin" };
  if (isGroupEnquiryOrigin(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}
