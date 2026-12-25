import { externalAppUrl, gemLogUrl, marketUrl } from "./externalApp";
import { gemLabPublicUrl, gemLabStaffAppUrl } from "./gemlab";

/** Where a system with one login starts it (docs/one-login.md). */
export const OWNER_SIGN_IN = "/owner-sign-in";

/** The group's own website for partners and buyers (sites/aura). Its form posts to /api/platform/enquiry. */
export const GROUP_SITE = "https://aura.baza-boutique.com";

/** Two more systems of the owner's that answer at a fixed address, like the group's website. */
export const AGENCY_SITE = "https://auralab.baza-boutique.com";
export const GROWTH_CENTRE = "https://growth.baza-boutique.com";

export type SystemLink = { label: string; href: string };
export type SaasSystem = { key: string; label: string; iconKey: string; preview?: SystemLink[]; links: SystemLink[] };

/**
 * The group's own systems, for the platform owner's "SaaS Business" menu
 * section. A new system is one more entry here and its key in
 * navSections.ts. Each has its own address, accounts and sign-in: these are
 * plain links, and nothing about the user is added to them. An address the
 * server doesn't know gives no link, and a system without links isn't shown,
 * unless it has a `preview`: its screens saved with sample data, served from
 * public/preview by this app until the system has an address of its own.
 *
 * `oneLogin`: the systems this person goes into without a password there
 * (src/lib/oneLogin.ts). Their "Sign in" starts at that system's own
 * /owner-sign-in, which comes back here for a pass.
 */
export function saasSystems(oneLogin: ReadonlySet<string> = new Set()): SaasSystem[] {
  const page = (address: string | null, path: string) => address && new URL(path, address).toString();
  const gemLog = gemLogUrl();
  const contentEngine = externalAppUrl(process.env.CONTENT_ENGINE_URL);
  const teaErp = externalAppUrl(process.env.TEA_ERP_URL);
  const realtySite = externalAppUrl(process.env.REALTY_SITE_URL);
  const primeOs = externalAppUrl(process.env.PRIME_OS_URL);
  const realtyPlatform = externalAppUrl(process.env.REALTY_PLATFORM_URL);
  const dineFlow = externalAppUrl(process.env.DINEFLOW_URL);
  const slaps = externalAppUrl(process.env.SLAPS_URL);
  const systems: (Omit<SaasSystem, "links"> & { links: { label: string; href: string | null }[] })[] = [
    {
      // Where the public looks for gems and buys them, and anybody can open a free shop.
      key: "platform:gemlog-marketplace",
      label: "GemLog Marketplace",
      iconKey: "marketplace",
      links: [{ label: "Open", href: marketUrl() }],
    },
    {
      // The system traders and shops run their business in: stock, sales, accounts.
      key: "platform:gemlog-os",
      label: "GemLog OS",
      iconKey: "gemLog",
      links: [
        { label: "Front page", href: page(gemLog, "/about") },
        { label: "Sign in", href: page(gemLog, "/login") },
        { label: "Marketplace", href: marketUrl() },
      ],
    },
    {
      // Gem labs. The front page is the public certificate check. Not hosted yet.
      key: "platform:gemlab-os",
      label: "GemLab OS",
      iconKey: "labSystem",
      preview: [
        { label: "Front page (preview)", href: "/preview/gemlab-os/home.html" },
        { label: "Sign in (preview)", href: "/preview/gemlab-os/sign-in.html" },
      ],
      links: [
        { label: "Front page", href: gemLabPublicUrl() },
        { label: "Sign in", href: page(gemLabStaffAppUrl(), "/login") },
      ],
    },
    {
      // Videos for YouTube channels. Has no public front page: its address opens the brands, or asks to sign in.
      // The owner's sign-in is separate from the one its client businesses use.
      key: "platform:content-engine",
      label: "YouTube Automation (Content Engine)",
      iconKey: "contentEngine",
      links: [
        { label: "Open", href: contentEngine },
        { label: "Sign in", href: page(contentEngine, oneLogin.has("content-engine") ? OWNER_SIGN_IN : "/admin/login") },
      ],
    },
    {
      // The front page is the public tea shop. Factories are the tea system's
      // clients; its owner page has a separate sign-in from the staff one.
      key: "platform:ceylon-tea",
      label: "Ceylon Tea",
      iconKey: "ceylonTea",
      links: [
        { label: "Front page", href: externalAppUrl(process.env.TEA_SHOP_URL) },
        ...(oneLogin.has("ceylon-tea")
          ? [
              { label: "Sign in", href: page(teaErp, OWNER_SIGN_IN) },
              { label: "Factory sign in", href: page(teaErp, "/login") },
            ]
          : [
              { label: "Sign in", href: page(teaErp, "/login") },
              { label: "Manage factories", href: page(teaErp, "/platform") },
            ]),
      ],
    },
    {
      // Property companies. Sold as RealtyOS; Prime OS is its first client's own
      // system, and each client has an address and database of its own. The owner
      // opens and looks after clients on a separate address with its own sign-in.
      key: "platform:realty-os",
      label: "Prime OS (RealtyOS)",
      iconKey: "realtyOs",
      links: [
        { label: "Front page", href: realtySite },
        { label: "Sign in", href: page(primeOs, "/prime-os/login") },
        { label: "Manage clients", href: page(realtyPlatform, "/prime-os/platform") },
      ],
    },
    {
      // Restaurants and hotels. Its own address opens the sign-in, for clients
      // and for the owner. Built, but not hosted yet.
      key: "platform:dineflow",
      label: "DineFlow",
      iconKey: "dineFlow",
      preview: [{ label: "Preview", href: "/preview/dineflow" }],
      links: [
        { label: "Front page", href: page(dineFlow, "/restaurants") },
        { label: "Sign in", href: dineFlow },
      ],
    },
    {
      // Membership associations. No public front page: the committee and staff
      // sign in at one page, members at another. Built, but not hosted yet.
      key: "platform:slaps",
      label: "SLAPS",
      iconKey: "slaps",
      preview: [{ label: "Preview", href: "/preview/slaps" }],
      links: [
        { label: "Sign in", href: page(slaps, "/login") },
        { label: "Member sign in", href: page(slaps, "/member-login") },
        { label: "Manage associations", href: page(slaps, "/platform") },
      ],
    },
    {
      // One place to go: it opens the dashboard, or its own sign-in once the
      // owner has switched sign-ins on over there.
      key: "platform:trading-lab",
      label: "Aura Trading Lab",
      iconKey: "tradingLab",
      links: [{ label: "Open", href: externalAppUrl(process.env.TRADING_LAB_URL) }],
    },
    {
      // The agency. Its front page shows every system to partners and buyers, and
      // what they send there arrives under Customer support. Signing in opens
      // its back office: clients, leads, websites and payments.
      key: "platform:aura-lab",
      label: "Aura Lab AI Agency",
      iconKey: "agency",
      links: [
        { label: "Front page", href: page(GROUP_SITE, "/") },
        { label: "Sign in", href: page(AGENCY_SITE, "/login") },
      ],
    },
    {
      // Marketing for the group's own shops. The browser itself asks for its name and password.
      key: "platform:growth-centre",
      label: "Growth Centre (Marketing)",
      iconKey: "growthCentre",
      links: [{ label: "Open", href: page(GROWTH_CENTRE, "/") }],
    },
  ];
  return systems
    .map((system) => ({ ...system, links: system.links.flatMap(({ label, href }) => (href ? [{ label, href }] : [])) }))
    .map((system) => (system.links.length === 0 && system.preview ? { ...system, links: system.preview } : system))
    .filter((system) => system.links.length > 0);
}
