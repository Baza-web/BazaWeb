import { externalAppUrl, gemLogUrl } from "./externalApp";
import { gemLabPublicUrl, gemLabStaffAppUrl } from "./gemlab";

export type SystemLink = { label: string; href: string };
export type SaasSystem = { key: string; label: string; iconKey: string; links: SystemLink[] };

/**
 * The group's own systems, for the platform owner's "SaaS Business" menu
 * section. A new system is one more entry here and its key in
 * navSections.ts. Each has its own address, accounts and sign-in: these are
 * plain links, and nothing about the user is added to them. An address the
 * server doesn't know gives no link, and a system without links isn't shown.
 */
export function saasSystems(): SaasSystem[] {
  const page = (address: string | null, path: string) => address && new URL(path, address).toString();
  const gemLog = gemLogUrl();
  const contentEngine = externalAppUrl(process.env.CONTENT_ENGINE_URL);
  const teaErp = externalAppUrl(process.env.TEA_ERP_URL);
  const systems = [
    {
      // Traders and shops: their stock, and the marketplace.
      key: "platform:gemlog-os",
      label: "GemLog OS",
      iconKey: "gemLog",
      links: [
        { label: "Front page", href: gemLog },
        { label: "Sign in", href: page(gemLog, "/login") },
      ],
    },
    {
      // Gem labs. The front page is the public certificate check.
      key: "platform:gemlab-os",
      label: "GemLab OS",
      iconKey: "labSystem",
      links: [
        { label: "Front page", href: gemLabPublicUrl() },
        { label: "Sign in", href: page(gemLabStaffAppUrl(), "/login") },
      ],
    },
    {
      // Has no public front page: its address opens the brands, or asks to sign in.
      // The owner's sign-in is separate from the one its client businesses use.
      key: "platform:content-engine",
      label: "Content Engine",
      iconKey: "contentEngine",
      links: [
        { label: "Open", href: contentEngine },
        { label: "Sign in", href: page(contentEngine, "/admin/login") },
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
        { label: "Sign in", href: page(teaErp, "/login") },
        { label: "Manage factories", href: page(teaErp, "/platform") },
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
  ];
  return systems
    .map((system) => ({ ...system, links: system.links.flatMap(({ label, href }) => (href ? [{ label, href }] : [])) }))
    .filter((system) => system.links.length > 0);
}
