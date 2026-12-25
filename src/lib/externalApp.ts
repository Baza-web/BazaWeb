/**
 * An address of another system from the environment, or null when it is unset
 * or isn't a plain absolute http(s) address — in which case its menu link
 * simply isn't rendered. The address is used exactly as configured: no token,
 * id or email is ever added to it.
 */
export function externalAppUrl(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!url.hostname || url.username || url.password) return null;
  return url.toString();
}

/**
 * GemLog OS, the traders' system: its front page, sign-in and sign-up.
 * GEMLOG_OS_URL, or the platform's own home host when only that is set.
 */
export function gemLogUrl(): string | null {
  const home = process.env.GEMFLOW_HOME_HOST?.trim();
  return externalAppUrl(process.env.GEMLOG_OS_URL) ?? externalAppUrl(home ? `https://${home}` : undefined);
}

/**
 * GemLog Marketplace, where the public buys: its own address (MARKET_HOST), or
 * GemLog OS's while it has none, which then shows the marketplace itself
 * (src/middleware.ts).
 */
export function marketUrl(): string | null {
  const host = process.env.MARKET_HOST?.trim();
  return externalAppUrl(host ? `https://${host}` : undefined) ?? gemLogUrl();
}
