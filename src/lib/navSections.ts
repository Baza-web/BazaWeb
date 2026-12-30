/**
 * The full side menu, grouped into sections that open when tapped. This only
 * decides where a link is shown; who may open a page is each page's own check.
 * An entry is listed by its key when it has one, otherwise by its address.
 */
export const NAV_SECTIONS = [
  // Only the platform owner is ever given these (src/lib/platformAdmin.ts).
  {
    id: "saas",
    label: "SaaS Business",
    iconKey: "sectionSaas",
    items: ["platform:gemlog-marketplace", "platform:gemlog-os", "platform:gemlab-os", "platform:content-engine", "platform:ceylon-tea", "platform:realty-os", "platform:dineflow", "platform:slaps", "platform:trading-lab", "platform:aura-lab", "platform:growth-centre", "/platform-admin/shops", "/platform-admin/marketplace-money", "/platform-admin/clients", "/platform-admin/money", "/platform-admin/support", "/platform-admin"],
  },
  {
    id: "stock",
    label: "Stock",
    iconKey: "sectionStock",
    items: [
      "/inventory",
      "/inventory/marketplace",
      "/inventory/marketplace/brands",
      "/my-shop",
      "/trade",
      "/inventory/where",
      "/inventory/recutting",
      "/inventory/lab-trips",
      "/inventory/booths",
      "/brokers",
      "/purchasing",
      "/qr",
    ],
  },
  {
    id: "certificates",
    label: "Certificates & labs",
    iconKey: "sectionCertificates",
    items: ["/certification", "/certificates", "external:gemlog-os", "external:gem-research-lab"],
  },
  {
    id: "sales",
    label: "Sales & customers",
    iconKey: "sectionSales",
    items: ["/sales", "/shopify-orders", "/market-orders", "/customers", "/whatsapp-orders", "/targets"],
  },
  {
    id: "workshop",
    label: "Orders & workshop",
    iconKey: "sectionWorkshop",
    items: ["/orders", "/repairs", "/name-necklaces", "/workshop"],
  },
  { id: "money", label: "Money & reports", iconKey: "sectionMoney", items: ["/accounting", "/accounting/payroll", "/accounting/cash-drawer", "/reports"] },
  {
    id: "team",
    label: "Team & messages",
    iconKey: "sectionTeam",
    items: ["/tasks", "/inbox", "/email", "/attendance", "/roster", "/leave", "/staff", "/groups"],
  },
  { id: "marketing", label: "Marketing & travel", iconKey: "sectionMarketing", items: ["/creative", "/travel"] },
  {
    id: "setup",
    label: "Business setup",
    iconKey: "sectionSetup",
    items: [
      "/settings",
      "/branches",
      "/brands",
      "/edit-requests",
      "/deletion-requests",
      "/activity",
      "/import",
    ],
  },
] as const;

type Entry = { href: string; key?: string };
export type NavSection<T> = { id: string; label: string; iconKey: string; items: T[] };

const HOME = "/dashboard";
const idOf = (item: Entry) => item.key ?? item.href;

/**
 * `top` stays above the sections (the dashboard); `loose` is anything no
 * section knows, so a page added later is never lost. Empty sections are left
 * out, and each keeps the order its entries came in.
 */
export function groupMenu<T extends Entry>(items: T[]): { top: T[]; sections: NavSection<T>[]; loose: T[] } {
  const known = new Set<string>([HOME, ...NAV_SECTIONS.flatMap((s) => s.items)]);
  return {
    top: items.filter((item) => idOf(item) === HOME),
    sections: NAV_SECTIONS.map((s) => ({
      id: s.id,
      label: s.label,
      iconKey: s.iconKey,
      items: items.filter((item) => (s.items as readonly string[]).includes(idOf(item))),
    })).filter((s) => s.items.length > 0),
    loose: items.filter((item) => !known.has(idOf(item))),
  };
}
