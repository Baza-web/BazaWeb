/**
 * Single tools: a business can have the whole system (Business.tools empty) or
 * only the tools listed there. These are the parts offered one by one on the
 * group's website; the names and what each may promise are in
 * docs/saas-solutions.md.
 *
 * `paths` is everything a tool needs to do its job, so tools share pages: a
 * sale needs the stock it is made from. Longest match wins, and anything not
 * named is closed, so a page added later stays closed for these businesses
 * until it is put here. Checked on every request in src/lib/auth.ts.
 */
export const TOOLS = [
  {
    key: "books",
    name: "Books That Never Sleep",
    about: "Accounting, sales, customers, stock, purchasing and reports",
    paths: ["/accounting", "/sales", "/shopify-orders", "/customers", "/inventory", "/purchasing", "/reports", "/import"],
  },
  {
    key: "people",
    name: "People Desk",
    about: "Roster, clock-in, leave and payroll",
    paths: ["/roster", "/attendance", "/leave", "/groups", "/accounting/payroll"],
  },
  {
    key: "messages",
    name: "Message to Order",
    about: "WhatsApp orders, and the sales, orders, customers and stock they become",
    paths: ["/whatsapp-orders", "/orders", "/sales", "/shopify-orders", "/customers", "/inventory"],
  },
  {
    key: "stock",
    name: "Stock Room",
    about: "Stock, transfers between branches and QR labels",
    paths: ["/inventory", "/qr", "/import"],
  },
  {
    key: "counter",
    name: "Shop Counter",
    about: "Sales, customers, stock and the cash drawer",
    paths: ["/sales", "/shopify-orders", "/customers", "/inventory", "/accounting/cash-drawer"],
  },
  {
    key: "customers",
    name: "Customer Memory",
    about: "Customers and email, with the sales and stock their history comes from",
    paths: ["/customers", "/email", "/sales", "/shopify-orders", "/inventory"],
  },
  {
    key: "jobs",
    name: "Job Tracker",
    about: "Orders, repairs, workshop and customers",
    paths: ["/orders", "/repairs", "/workshop", "/customers"],
  },
  {
    key: "goods",
    name: "Goods Out",
    about: "Goods on approval with buyers and agents (memos), with stock, sales and customers",
    paths: ["/brokers", "/inventory", "/sales", "/shopify-orders", "/customers"],
  },
  {
    key: "fair",
    name: "Fair Stand",
    about: "Stock taken to a show, sold there and counted back in, with stock, sales and customers",
    paths: ["/inventory/booths", "/inventory", "/sales", "/shopify-orders", "/customers"],
  },
  {
    key: "necklaces",
    name: "Name Necklaces",
    about: "12 designs for a name, the customer list, and printing at the exact size",
    paths: ["/name-necklaces"],
  },
  {
    key: "shop",
    name: "Marketplace Shop",
    about: "The free shop on the marketplace: up to 20 pieces, each with photos, price and stone details, and buyers' orders and offers",
    paths: ["/my-shop", "/market-orders", "/listing-help"],
  },
] as const;

export type ToolKey = (typeof TOOLS)[number]["key"];

/** Every business has these, whatever it bought: its own people, settings and messages. */
const ALWAYS = [
  "/dashboard",
  "/certificates", // the papers of its pieces, whatever it uses them for
  "/not-included",
  "/account",
  "/settings",
  "/staff",
  "/branches",
  "/inbox",
  "/notifications",
  "/activity",
  "/edit-requests",
  "/deletion-requests",
  "/platform-admin", // has its own, stricter check
];

/** Made for gem traders and jewellers. Only the whole system has them, or a tool that names one itself. */
const WHOLE_SYSTEM_ONLY = [
  "/inventory/where",
  "/inventory/recutting",
  "/inventory/lab-trips",
  "/inventory/booths",
  "/inventory/marketplace",
  "/inventory/consignment",
  "/inventory/directory",
  "/inventory/price-code",
];

/** Downloads belong to the part they come from. */
const EXPORTS: Record<string, string> = {
  accounting: "/accounting",
  "ap-aging": "/accounting",
  "ar-aging": "/accounting",
  "balance-sheet": "/accounting",
  "cash-flow": "/accounting",
  "general-ledger": "/accounting",
  customers: "/customers",
  "customers-new-template": "/customers",
  inventory: "/inventory",
  "inventory-new-template": "/inventory",
  orders: "/orders",
  purchasing: "/purchasing",
  sales: "/sales",
  staff: "/staff",
};

/** How many pieces a free shop may have at a time. Sold ones don't count. With any other tool, or the whole system, there is no limit. */
export const FREE_SHOP_PIECES = 20;

/** Has nothing but the free shop: what somebody gets who opens a shop on the marketplace by themselves. */
export const onlyFreeShop = (tools: readonly string[]) => tools.length === 1 && tools[0] === "shop";

const under = (path: string, part: string) => path === part || path.startsWith(`${part}/`);

/** Only keys we know, each once, in the list's own order. */
export function cleanTools(keys: readonly string[]): ToolKey[] {
  return TOOLS.filter((t) => keys.includes(t.key)).map((t) => t.key);
}

/**
 * May a business with these tools open this address? `tools` empty = the whole
 * system. A list of keys that no longer exist opens only what everybody has.
 */
export function canOpen(tools: readonly string[], address: string): boolean {
  if (tools.length === 0) return true;
  let path: string;
  try {
    path = decodeURIComponent(address.split(/[?#]/)[0]); // the router decodes too: /inventory/%62ooths is the booths page
  } catch {
    return false;
  }
  if (under(path, "/api")) {
    if (!under(path, "/api/export")) return true; // sign-in, notifications: each has its own check
    path = EXPORTS[path.split("/")[3] ?? ""] ?? "";
  }
  const theirs = TOOLS.filter((t) => tools.includes(t.key)).flatMap((t): readonly string[] => t.paths);
  const special = WHOLE_SYSTEM_ONLY.find((p) => under(path, p));
  if (special) return theirs.includes(special);
  return [...ALWAYS, ...theirs].some((p) => under(path, p));
}
