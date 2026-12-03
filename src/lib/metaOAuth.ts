import "server-only";

const GRAPH_API_VERSION = "v21.0";
const AUTH_URL = "https://www.facebook.com/v21.0/dialog/oauth";

// business_management is only requested because some Business-Manager-owned
// Pages require it for /me/accounts to list them at all; we never call any
// other business_management endpoint.
const SCOPES = "pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management";

export function metaConnectConfigured() {
  return Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.META_OAUTH_REDIRECT_URI);
}

export function buildMetaAuthUrl(state: string) {
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", process.env.META_APP_ID!);
  url.searchParams.set("redirect_uri", process.env.META_OAUTH_REDIRECT_URI!);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", SCOPES);
  url.searchParams.set("response_type", "code");
  return url.toString();
}

async function graphGet(path: string, params: Record<string, string>) {
  const url = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const res = await fetch(url.toString());
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(data?.error?.message || `Meta Graph API request to ${path} failed.`);
  }
  return data;
}

/** First leg: the short-lived user token the OAuth callback's ?code exchanges for. */
export async function exchangeMetaCode(code: string): Promise<string> {
  const data = await graphGet("oauth/access_token", {
    client_id: process.env.META_APP_ID!,
    client_secret: process.env.META_APP_SECRET!,
    redirect_uri: process.env.META_OAUTH_REDIRECT_URI!,
    code,
  });
  return data.access_token as string;
}

/**
 * Second leg: trades a short-lived (or still-valid long-lived) token for a
 * fresh long-lived one (~60 days). Also used by the refresh cron to renew a
 * stored Page token before it expires — Meta's own recommended pattern for
 * keeping a connection alive without the user logging in again.
 */
export async function exchangeForLongLivedToken(token: string): Promise<string> {
  const data = await graphGet("oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: process.env.META_APP_ID!,
    client_secret: process.env.META_APP_SECRET!,
    fb_exchange_token: token,
  });
  return data.access_token as string;
}

export type MetaConnectablePage = {
  id: string;
  name: string;
  accessToken: string;
  instagramBusinessId: string | null;
  instagramUsername: string | null;
};

/**
 * Lists every Facebook Page the authenticated user manages, each with its
 * own long-lived Page access token (Graph API returns per-page tokens
 * already scoped from a long-lived user token) and its linked Instagram
 * Business account, if any — Instagram can only ever be connected through
 * its linked Page, never directly.
 */
export async function listConnectablePages(longLivedUserToken: string): Promise<MetaConnectablePage[]> {
  const data = await graphGet("me/accounts", { access_token: longLivedUserToken, fields: "id,name,access_token" });
  const pages = (data.data ?? []) as { id: string; name: string; access_token: string }[];

  return Promise.all(
    pages.map(async (page) => {
      try {
        const detail = await graphGet(page.id, {
          access_token: page.access_token,
          fields: "instagram_business_account{id,username}",
        });
        const ig = detail.instagram_business_account as { id: string; username: string } | undefined;
        return {
          id: page.id,
          name: page.name,
          accessToken: page.access_token,
          instagramBusinessId: ig?.id ?? null,
          instagramUsername: ig?.username ?? null,
        };
      } catch {
        // A Page lacking permission to read this field shouldn't block the
        // whole list — it just shows up with no Instagram option.
        return { id: page.id, name: page.name, accessToken: page.access_token, instagramBusinessId: null, instagramUsername: null };
      }
    }),
  );
}
