import "server-only";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const BUSINESS_SCOPE = "https://www.googleapis.com/auth/business.manage";
const ACCOUNT_MANAGEMENT_API = "https://mybusinessaccountmanagement.googleapis.com/v1";
const BUSINESS_INFORMATION_API = "https://mybusinessbusinessinformation.googleapis.com/v1";

export function googleBusinessConnectConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_BUSINESS_REDIRECT_URI,
  );
}

export function buildGoogleBusinessAuthUrl(state: string) {
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!);
  url.searchParams.set("redirect_uri", process.env.GOOGLE_BUSINESS_REDIRECT_URI!);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", BUSINESS_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", state);
  return url.toString();
}

type TokenResponse = { access_token: string; refresh_token?: string; expires_in: number };

export async function exchangeGoogleBusinessCode(code: string): Promise<TokenResponse> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: process.env.GOOGLE_BUSINESS_REDIRECT_URI!,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`Google token exchange failed: ${res.status} ${await res.text()}`);
  return res.json();
}

/** Refreshes a stored refresh token into a short-lived access token for the two Business Profile APIs below. */
export async function refreshGoogleBusinessAccessToken(refreshToken: string): Promise<string> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Google token refresh failed: ${res.status} ${await res.text()}`);
  const data: TokenResponse = await res.json();
  return data.access_token;
}

/**
 * Thrown by listConnectableLocations when Google's Business Profile APIs
 * return a quota of 0 for this Google Cloud project — meaning the one-time
 * "Basic API Access" request (see DEPLOY.md) hasn't been approved yet. This
 * is a separate gate from the OAuth login itself: a staff member can sign in
 * with Google and grant consent just fine, but listing their locations still
 * needs this extra, Google-administered approval first.
 */
export class GoogleBusinessAccessNotGrantedError extends Error {
  constructor() {
    super(
      "Google hasn't approved Business Profile API access for this app yet — see DEPLOY.md's \"Connect with Google\" section for the request form.",
    );
  }
}

async function businessApiGet(baseUrl: string, path: string, accessToken: string) {
  const res = await fetch(`${baseUrl}/${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (res.status === 403 || res.status === 429) throw new GoogleBusinessAccessNotGrantedError();
  if (!res.ok) throw new Error(`Google Business Profile API ${path} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

export type GoogleConnectableLocation = { name: string; title: string };

export async function listConnectableLocations(accessToken: string): Promise<GoogleConnectableLocation[]> {
  const accountsData = await businessApiGet(ACCOUNT_MANAGEMENT_API, "accounts", accessToken);
  const accounts = (accountsData.accounts ?? []) as { name: string }[];

  const locations: GoogleConnectableLocation[] = [];
  for (const account of accounts) {
    const data = await businessApiGet(
      BUSINESS_INFORMATION_API,
      `${account.name}/locations?readMask=title`,
      accessToken,
    );
    const accountLocations = (data.locations ?? []) as { name: string; title: string }[];
    locations.push(...accountLocations.map((l) => ({ name: l.name, title: l.title })));
  }
  return locations;
}
