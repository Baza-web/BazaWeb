import Link from "next/link";
import { Youtube } from "lucide-react";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub, canManageIntegrations } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import { listBrandAccounts } from "@/lib/brandSocialAccounts";
import { metaConnectConfigured } from "@/lib/metaOAuth";
import { googleBusinessConnectConfigured } from "@/lib/googleBusiness";
import { TokenField } from "@/components/TokenField";
import { InstagramLogo, FacebookLogo, PinterestLogo, TelegramLogo, Butterfly, Storefront, FileText, MapPin, CheckCircle, WarningCircle } from "@/components/icons";
import { connectChannel, disconnectChannel } from "./actions";
import type { ConnectedPlatform } from "@prisma/client";

const PLATFORM_META: Record<
  ConnectedPlatform,
  {
    label: string;
    description: string;
    externalIdLabel: string;
    externalIdPlaceholder: string;
    tokenLabel: string;
    /** Set when this platform's credential has two parts packed together (WordPress: username; Shopify: Client ID) — see each platform's own lib. */
    extraFieldLabel?: string;
    extraFieldPlaceholder?: string;
    icon: any;
    iconBg: string;
    /** No self-serve manual token exists for this platform — it can only be connected via its own login button, never pasted in. */
    oauthOnly?: boolean;
  }
> = {
  INSTAGRAM: {
    label: "Instagram",
    description: "Auto-publishes approved posts to this business account the moment their scheduled time arrives.",
    externalIdLabel: "Business account ID",
    externalIdPlaceholder: "17841400000000000",
    tokenLabel: "Access token",
    icon: InstagramLogo,
    iconBg: "linear-gradient(135deg,#f58529,#dd2a7b,#8134af)",
  },
  FACEBOOK: {
    label: "Facebook",
    description: "Posts a photo and caption directly to this Page.",
    externalIdLabel: "Page ID",
    externalIdPlaceholder: "100000000000000",
    tokenLabel: "Access token",
    icon: FacebookLogo,
    iconBg: "#1877f2",
  },
  PINTEREST: {
    label: "Pinterest",
    description: "Pins straight to this board — good for new-arrival lookbooks.",
    externalIdLabel: "Board ID",
    externalIdPlaceholder: "548943too0000000",
    tokenLabel: "Access token",
    icon: PinterestLogo,
    iconBg: "#e60023",
  },
  TELEGRAM: {
    label: "Telegram",
    description: "Posts a photo and caption to this channel — add the bot as an admin of the channel first.",
    externalIdLabel: "Channel chat ID",
    externalIdPlaceholder: "@yourchannel or -1001234567890",
    tokenLabel: "Bot token",
    icon: TelegramLogo,
    iconBg: "#229ED9",
  },
  BLUESKY: {
    label: "Bluesky",
    description: "Posts an image and text to this account — create an App Password in Bluesky Settings, never your real password.",
    externalIdLabel: "Handle",
    externalIdPlaceholder: "yourbrand.bsky.social",
    tokenLabel: "App password",
    icon: Butterfly,
    iconBg: "#1185FE",
  },
  WORDPRESS: {
    label: "WordPress",
    description: "Publishes Blog posts to this site via the REST API using an Application Password (Users > Profile > Application Passwords, WordPress 5.6+).",
    externalIdLabel: "Site URL",
    externalIdPlaceholder: "https://yourbrand.com",
    tokenLabel: "Application password",
    extraFieldLabel: "WordPress username",
    extraFieldPlaceholder: "admin",
    icon: FileText,
    iconBg: "#21759B",
  },
  SHOPIFY: {
    label: "Shopify",
    description:
      "Lets Customers → Bulk add and Inventory → Add new items pull straight from this store on demand. Needs a custom app's Client ID + Client Secret from Shopify's Dev Dashboard (Settings → Apps and sales channels → Develop apps → Create an app), not a plain access token — Shopify stopped issuing those for new apps.",
    externalIdLabel: "Shop domain",
    externalIdPlaceholder: "my-store.myshopify.com",
    tokenLabel: "Client secret",
    extraFieldLabel: "Client ID",
    extraFieldPlaceholder: "e.g. a1b2c3d4e5f6...",
    icon: Storefront,
    iconBg: "#95bf47",
  },
  YOUTUBE: { label:"YouTube", description:"Connect this brand’s YouTube channel using Google OAuth. Approved videos upload as private drafts for review; public publishing remains manual.", externalIdLabel:"YouTube channel ID", externalIdPlaceholder:"UC…", tokenLabel:"OAuth credential", icon:Youtube, iconBg:"#FF0000", oauthOnly:true },
  GOOGLE_BUSINESS: {
    label: "Google Business Profile",
    description:
      "Drafts a post for a Creative to copy across by hand — Google hasn't approved auto-publish access for this app yet, so this just remembers which location this brand is.",
    externalIdLabel: "Location",
    externalIdPlaceholder: "locations/12345678901234567890",
    tokenLabel: "Access token",
    icon: MapPin,
    iconBg: "#4285F4",
    oauthOnly: true,
  },
};

const PLATFORM_ORDER: ConnectedPlatform[] = [
  "INSTAGRAM",
  "FACEBOOK",
  "GOOGLE_BUSINESS",
  "YOUTUBE",
  "PINTEREST",
  "TELEGRAM",
  "BLUESKY",
  "WORDPRESS",
  "SHOPIFY",
];

export default async function ChannelsPage({
  searchParams,
}: {
  searchParams: Promise<{ brand?: string; error?: string; message?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canAccessCreativeHub(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }
  const canManage = canManageIntegrations(session.roles);

  const { brand: brandParam, error, message } = await searchParams;
  const brands = await db.brand.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const selectedBrand = brands.find((b) => b.id === brandParam) ?? brands.find((b) => b.name === "Baza Boutique") ?? brands[0];

  const accounts = selectedBrand ? await listBrandAccounts(selectedBrand.id) : new Map();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Channels</h1>
          <p className="text-sm text-stone-500">
            Connect each brand&apos;s own marketing accounts — nothing here is shared across brands.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/creative" className="btn-secondary">
            Back to Creative Hub
          </Link>
          {brands.length > 0 && (
            <form action="/creative/channels" className="flex items-end gap-2">
              <select className="input" name="brand" defaultValue={selectedBrand?.id}>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn-secondary">
                Switch
              </button>
            </form>
          )}
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {message && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{message}</p>}

      {!selectedBrand ? (
        <div className="card text-sm text-stone-500">
          No brands set up yet.{" "}
          {canManage ? (
            <Link href="/brands" className="text-brand-700 hover:underline">
              Add one in Brands
            </Link>
          ) : (
            "Ask an Admin to add one in Brands."
          )}{" "}
          first.
        </div>
      ) : (
        <>
          {!canManage && (
            <p className="text-xs text-stone-400">
              Only an Owner can connect or disconnect a channel — you can see what&apos;s connected here so you know whether
              scheduling auto-publish will actually work.
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {PLATFORM_ORDER.map((platform) => {
              const meta = PLATFORM_META[platform];
              const Icon = meta.icon;
              const account = accounts.get(platform);
              const showMetaLogin = (platform === "FACEBOOK" || platform === "INSTAGRAM") && metaConnectConfigured();
              const showGoogleLogin = platform === "GOOGLE_BUSINESS" && googleBusinessConnectConfigured();
              const showYouTubeLogin = platform === "YOUTUBE";

              return (
                <div key={platform} className="card space-y-4">
                  <div className="flex items-start gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                      style={{ background: meta.iconBg }}
                    >
                      <Icon size={20} color="#fff" aria-hidden="true" />
                    </div>
                    <div className="flex-1">
                      <p className="font-display text-base font-semibold text-ink-900">{meta.label}</p>
                      <p className="text-xs text-stone-500">{meta.description}</p>
                    </div>
                  </div>

                  {account ? (
                    <div className="space-y-2 rounded-lg bg-stone-50 p-3">
                      <p className="flex items-center gap-1.5 text-sm font-medium text-green-700">
                        <CheckCircle size={16} aria-hidden="true" />
                        Connected
                      </p>
                      <p className="text-xs text-stone-500">
                        {meta.externalIdLabel}: <span className="font-mono text-stone-700">{account.externalAccountId}</span>
                      </p>
                      <p className="text-xs text-stone-400">
                        By {account.connectedByEmail} on {formatDateTime(account.connectedAt)}
                      </p>
                      {account.lastError && (
                        <p className="flex items-start gap-1.5 text-xs text-red-700">
                          <WarningCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                          Last attempt failed: {account.lastError}
                        </p>
                      )}
                      {canManage && (
                        <div className="space-y-2 pt-1">
                          {showMetaLogin && (
                            <a href={`/api/auth/meta/connect?brand=${selectedBrand.id}`} className="block text-xs font-medium text-brand-700 hover:underline">
                              Reconnect via Facebook login
                            </a>
                          )}
                          {showYouTubeLogin && <a href={`/api/youtube/connect?brandId=${selectedBrand.id}`} className="block text-xs font-medium text-brand-700 hover:underline">Reconnect YouTube via Google</a>}
                          {showGoogleLogin && (
                            <a href={`/api/auth/google/business/connect?brand=${selectedBrand.id}`} className="block text-xs font-medium text-brand-700 hover:underline">
                              Reconnect via Google login
                            </a>
                          )}
                          {meta.oauthOnly ? (
                            <form action={disconnectChannel.bind(null, selectedBrand.id, platform)}>
                              <button type="submit" className="text-xs font-medium text-red-600 hover:underline">
                                Disconnect
                              </button>
                            </form>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <details className="text-xs">
                                <summary className="cursor-pointer text-brand-700 hover:underline">
                                  {showMetaLogin ? "Paste a token manually instead" : "Replace connection"}
                                </summary>
                                <form action={connectChannel.bind(null, selectedBrand.id, platform)} className="mt-2 space-y-2">
                                  <div>
                                    <label className="label">{meta.externalIdLabel}</label>
                                    <input className="input" name="externalAccountId" placeholder={meta.externalIdPlaceholder} required />
                                  </div>
                                  {meta.extraFieldLabel && (
                                    <div>
                                      <label className="label">{meta.extraFieldLabel}</label>
                                      <input className="input" name="extraField" placeholder={meta.extraFieldPlaceholder} required />
                                    </div>
                                  )}
                                  <div>
                                    <label className="label">{meta.tokenLabel}</label>
                                    <TokenField name="accessToken" required />
                                  </div>
                                  <button type="submit" className="btn-primary text-xs">
                                    Save new token
                                  </button>
                                </form>
                              </details>
                              <form action={disconnectChannel.bind(null, selectedBrand.id, platform)}>
                                <button type="submit" className="text-xs font-medium text-red-600 hover:underline">
                                  Disconnect
                                </button>
                              </form>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : !canManage ? (
                    <p className="rounded-lg bg-stone-50 p-3 text-sm text-stone-500">Not connected.</p>
                  ) : platform === "YOUTUBE" ? (
                    <div className="space-y-2"><a href={`/api/youtube/connect?brandId=${selectedBrand.id}`} className="btn-primary block text-center text-sm">Connect YouTube with Google</a><p className="text-xs text-stone-400">Connect this brand channel. Approved landscape videos and Shorts are uploaded privately for review.</p></div>
                  ) : platform === "GOOGLE_BUSINESS" && !showGoogleLogin ? (
                    <p className="rounded-lg bg-stone-50 p-3 text-sm text-stone-500">
                      Ask your developer to set up Google Business Profile login (see DEPLOY.md) — there&apos;s no manual
                      token to paste for this one.
                    </p>
                  ) : showGoogleLogin ? (
                    <div className="space-y-2">
                      <a href={`/api/auth/google/business/connect?brand=${selectedBrand.id}`} className="btn-primary block text-center text-sm">
                        Connect with Google
                      </a>
                      <p className="text-xs text-stone-400">
                        Drafts stay manual until Google approves this app for auto-publish — connecting just remembers
                        which location this brand is.
                      </p>
                    </div>
                  ) : showMetaLogin ? (
                    <div className="space-y-2">
                      <a href={`/api/auth/meta/connect?brand=${selectedBrand.id}`} className="btn-primary block text-center text-sm">
                        Connect with Facebook
                      </a>
                      {platform === "INSTAGRAM" && (
                        <p className="text-xs text-stone-400">
                          Instagram connects through its linked Facebook Page — you&apos;ll pick the Page on the next screen.
                        </p>
                      )}
                      <details className="text-xs">
                        <summary className="cursor-pointer text-stone-500 hover:underline">Paste a token manually instead</summary>
                        <form action={connectChannel.bind(null, selectedBrand.id, platform)} className="mt-2 space-y-2">
                          <div>
                            <label className="label">{meta.externalIdLabel}</label>
                            <input className="input" name="externalAccountId" placeholder={meta.externalIdPlaceholder} required />
                          </div>
                          <div>
                            <label className="label">{meta.tokenLabel}</label>
                            <TokenField name="accessToken" required />
                          </div>
                          <button type="submit" className="btn-primary text-xs">
                            Connect
                          </button>
                        </form>
                      </details>
                    </div>
                  ) : (
                    <form action={connectChannel.bind(null, selectedBrand.id, platform)} className="space-y-2">
                      <div>
                        <label className="label">{meta.externalIdLabel}</label>
                        <input className="input" name="externalAccountId" placeholder={meta.externalIdPlaceholder} required />
                      </div>
                      {meta.extraFieldLabel && (
                        <div>
                          <label className="label">{meta.extraFieldLabel}</label>
                          <input className="input" name="extraField" placeholder={meta.extraFieldPlaceholder} required />
                        </div>
                      )}
                      <div>
                        <label className="label">{meta.tokenLabel}</label>
                        <TokenField name="accessToken" required />
                      </div>
                      <button type="submit" className="btn-primary text-sm">
                        Connect
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-xs text-stone-400">
            <FileText size={12} className="mr-1 inline" aria-hidden="true" />
            Connecting a channel is one click — paste an access token once, and every auto-publish rule runs itself from then on.
          </p>
        </>
      )}
    </div>
  );
}
