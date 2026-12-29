import type { Metadata } from "next";
import Link from "next/link";
import type { Role } from "@prisma/client";
import { requireSessionOrRedirect } from "@/lib/auth";
import { db, unscopedDb } from "@/lib/db";
import { ROLE_LABELS, canEditNavOrder, canManageAccounting, canManageInventory, canManagePayroll, canPublishItems, canRecordSale, canViewCertification, canViewTradeRoom } from "@/lib/rbac";
import { shopifyMenu } from "@/lib/shopifyOrders";
import { WAITING_SHOPS } from "@/lib/sellerDetails";
import { REPORTS_TO_LOOK_UP } from "@/lib/labReportQueue";
import { gemLabStaffAppUrl } from "@/lib/gemlab";
import { gemLogUrl, marketUrl } from "@/lib/externalApp";
import { oneLoginSystems } from "@/lib/oneLogin";
import { saasSystems, type SystemLink } from "@/lib/saasSystems";
import { withSimpleMenu } from "@/lib/simpleMenu";
import { canOpen, onlyFreeShop } from "@/lib/tools";
import { endTrials } from "@/lib/upgrade";
import { onTrial } from "@/lib/upgradeRules";
import { formatDateTime } from "@/lib/utils";
import { getNavOrder, applyNavOrder } from "@/lib/navOrder";
import { clientsLate } from "@/lib/clientMoney";
import { accountsToCheck } from "@/lib/marketBank";
import { unsettledMoney } from "@/lib/marketCheckout";
import { shopOrdersWaiting } from "@/lib/marketOrders";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { isMarketApart, marketplaceCategories } from "@/lib/storefront";
import { AppShell } from "@/components/AppShell";
import { MarketShell } from "@/components/market/MarketShell";
import { SellerBar } from "@/components/market/SellerBar";
import { CurrencyProvider } from "@/components/CurrencyProvider";
import { logout, updateNavOrder } from "./actions";
import { ShopkeeperFrame } from "./ShopkeeperFrame";

const NAV: { href: string; label: string; iconKey: string; roles?: Role[] }[] = [
  { href: "/dashboard", label: "Dashboard", iconKey: "dashboard" },
  { href: "/inventory", label: "Inventory", iconKey: "inventory" },
  { href: "/inventory/where", label: "Where is my stock", iconKey: "custody" },
  { href: "/inventory/recutting", label: "Recutting", iconKey: "recut" },
  { href: "/inventory/lab-trips", label: "Lab trips", iconKey: "labTrip" },
  {
    href: "/inventory/booths",
    label: "Booths",
    iconKey: "booth",
    roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT"],
  },
  {
    href: "/certification",
    label: "Certification",
    iconKey: "certification",
    roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT"],
  },
  { href: "/customers", label: "Customers", iconKey: "customers" },
  {
    href: "/sales",
    label: "Sales",
    iconKey: "sales",
    roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT"],
  },
  {
    href: "/whatsapp-orders",
    label: "WhatsApp Orders",
    iconKey: "whatsapp",
    roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT"],
  },
  {
    href: "/targets",
    label: "Targets",
    iconKey: "targets",
    roles: ["OWNER", "ADMIN", "MANAGER", "SALES"],
  },
  {
    href: "/accounting",
    label: "Accounting",
    iconKey: "accounting",
    roles: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"],
  },
  {
    href: "/reports",
    label: "Reports",
    iconKey: "reports",
    roles: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"],
  },
  { href: "/tasks", label: "Project and Tasks", iconKey: "tasks" },
  { href: "/orders", label: "Orders Handling", iconKey: "orders" },
  {
    href: "/workshop",
    label: "Workshop & Supplies",
    iconKey: "workshop",
    roles: ["OWNER", "ADMIN", "MANAGER", "CRAFTSMAN"],
  },
  {
    href: "/qr",
    label: "QR Management",
    iconKey: "qr",
    roles: ["OWNER", "ADMIN", "MANAGER"],
  },
  {
    href: "/repairs",
    label: "Repairs & Custom Orders",
    iconKey: "repairs",
    roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CRAFTSMAN"],
  },
  {
    href: "/name-necklaces",
    label: "Name Necklace fonts",
    iconKey: "nameNecklace",
    roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CRAFTSMAN"],
  },
  {
    href: "/purchasing",
    label: "Purchasing",
    iconKey: "purchasing",
    roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT"],
  },
  { href: "/leave", label: "Leave", iconKey: "leave" },
  { href: "/attendance", label: "Attendance", iconKey: "attendance" },
  { href: "/roster", label: "Roster", iconKey: "roster" },
  { href: "/inbox", label: "Inbox", iconKey: "inbox" },
  { href: "/email", label: "Email", iconKey: "email" },
  { href: "/staff", label: "Staff", iconKey: "staff", roles: ["OWNER", "ADMIN", "MANAGER"] },
  { href: "/groups", label: "Groups", iconKey: "groups", roles: ["OWNER", "ADMIN", "MANAGER"] },
  { href: "/branches", label: "Branches", iconKey: "branches", roles: ["OWNER", "ADMIN"] },
  { href: "/brands", label: "Brands", iconKey: "brands", roles: ["OWNER", "ADMIN"] },
  { href: "/brokers", label: "Brokers & Memos", iconKey: "brokers", roles: ["OWNER", "ADMIN"] },
  { href: "/deletion-requests", label: "Deletion requests", iconKey: "deletions", roles: ["OWNER", "ADMIN"] },
  { href: "/edit-requests", label: "Edit requests", iconKey: "edits", roles: ["OWNER", "ADMIN"] },
  { href: "/activity", label: "Activity log", iconKey: "activity", roles: ["OWNER", "ADMIN"] },
  { href: "/creative", label: "Creative Hub", iconKey: "creative", roles: ["OWNER", "ADMIN", "CREATIVE"] },
  { href: "/travel", label: "Travel & Experiences", iconKey: "travel", roles: ["OWNER", "ADMIN"] },
  { href: "/import", label: "Bulk import", iconKey: "import", roles: ["OWNER"] },
  { href: "/settings", label: "Settings", iconKey: "settings", roles: ["OWNER"] },
];

type NavEntry = { href: string; label: string; iconKey: string; key?: string; external?: boolean; links?: SystemLink[] };

/** What the sidebar order remembers this entry by — fixed, so changing GEMLAB_STAFF_APP_URL never loses its place. */
const LAB_SYSTEM_NAV_KEY = "external:gem-research-lab";
const GEMLOG_NAV_KEY = "external:gemlog-os";

function insertAfter(items: NavEntry[], href: string, entry: NavEntry): NavEntry[] {
  const at = items.findIndex((item) => item.href === href);
  return at === -1 ? [...items, entry] : [...items.slice(0, at + 1), entry, ...items.slice(at + 1)];
}

/** Each business sees its own name on the browser tab and when the app is put on a phone's home screen. */
export async function generateMetadata(): Promise<Metadata> {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  const business = await db.business.findUnique({ where: { id: session.businessId }, select: { slug: true, logoUrl: true } });
  return {
    title: session.businessName,
    manifest: business ? `/app-manifest/${business.slug}` : null,
    appleWebApp: { capable: true, title: session.businessName, statusBarStyle: "default" },
    ...(business?.logoUrl ? { icons: { icon: business.logoUrl, apple: business.logoUrl } } : {}),
  };
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  if (session.shopBrandId) return <ShopkeeperFrame session={session} brandId={session.shopBrandId}>{children}</ShopkeeperFrame>;

  const [unreadNotifications, unreadMessages, openAttendanceLog, navOrder, business, pushSubscriptionCount] =
    await Promise.all([
      db.notification.count({ where: { staffId: session.staffId, readAt: null } }),
      db.message.count({ where: { recipientId: session.staffId, readAt: null } }),
      db.attendanceLog.findFirst({ where: { staffId: session.staffId, clockOutAt: null } }),
      getNavOrder(),
      db.business.findUnique({ where: { id: session.businessId }, select: { logoUrl: true, showGemLabStaffLink: true, showGemLogLink: true, simpleMenu: true, tradeApprovedAt: true, practiceFilledAt: true, marketStatus: true, storefrontEnabled: true, tools: true, trialPlan: true, trialEndsAt: true, trialClosedAt: true, askedPlan: true } }),
      db.pushSubscription.count({ where: { staffId: session.staffId } }),
    ]);

  const trying = Boolean(business && onTrial(business));
  if (business?.trialEndsAt && !trying && !business.trialClosedAt) await endTrials(session.businessId);

  // Platform Admin isn't a Role (it has to work the same no matter which
  // business the superadmin is currently logged into — see platformAdmin.ts),
  // so it's appended here instead of living in NAV's roles-based filter.
  // With it come the group's own systems (src/lib/saasSystems.ts).
  const platformAdmin = await isPlatformSuperadmin(session);
  const [late, newShops, reports, labReports, orders, money, accounts] = platformAdmin
    ? await Promise.all([clientsLate(), unscopedDb.business.count({ where: WAITING_SHOPS }), unscopedDb.marketReport.count({ where: { closedAt: null } }), unscopedDb.stoneReport.count({ where: REPORTS_TO_LOOK_UP }), unscopedDb.business.count({ where: { askedPlan: { not: null } } }), unsettledMoney(), accountsToCheck()])
    : [0, 0, 0, 0, 0, null, []];
  const marketMoney = money ? money.refund.length + money.held.length + money.due.length + money.problems.length + accounts.length : 0;
  const shopsWaiting = newShops + reports + labReports + orders;
  const labSystemUrl = gemLabStaffAppUrl();
  const gemLog = marketUrl();
  // A business with single tools sees only their pages (src/lib/tools.ts); the pages check it themselves too.
  const singleTools = session.tools.length > 0;
  const roleFilteredNav: NavEntry[] = NAV.filter((item) => (!item.roles || item.roles.some((r) => session.roles.includes(r))) && canOpen(session.tools, item.href));
  // Normally buttons on Accounting: they need their own place when a tool has them without the rest of it.
  if (!canOpen(session.tools, "/accounting")) {
    if (canOpen(session.tools, "/accounting/payroll") && canManagePayroll(session.roles)) roleFilteredNav.push({ href: "/accounting/payroll", label: "Payroll", iconKey: "accounting" });
    if (canOpen(session.tools, "/accounting/cash-drawer") && canManageAccounting(session.roles)) roleFilteredNav.push({ href: "/accounting/cash-drawer", label: "Cash drawer", iconKey: "accounting" });
  }
  if (!singleTools && canPublishItems(session.roles) && canManageInventory(session.roles) && (await db.brand.count({ where: { active: true } })) > 0) roleFilteredNav.push({ href: "/inventory/marketplace/brands", label: "Brand shops", iconKey: "marketplace" });
  // The whole system has them as a button on Certification; single tools have no such page.
  if (singleTools && canViewCertification(session.roles) && (session.tools.includes("shop") || canOpen(session.tools, "/inventory"))) roleFilteredNav.push({ href: "/certificates", label: "Certificates", iconKey: "certification" });
  if (session.tools.includes("shop") && canPublishItems(session.roles)) roleFilteredNav.push({ href: "/my-shop", label: "My shop", iconKey: "marketplace" });
  // Buyers' orders: in the menu once the shop is open to buyers, or has had one. The page checks the role itself.
  if (canOpen(session.tools, "/market-orders") && canPublishItems(session.roles) && canManageInventory(session.roles) && business && !business.practiceFilledAt) {
    const [waiting, any] = await Promise.all([shopOrdersWaiting(session.businessId), db.marketOrder.count()]);
    if (any > 0 || (business.storefrontEnabled && business.marketStatus === "APPROVED")) roleFilteredNav.push({ href: "/market-orders", label: waiting > 0 ? `Marketplace orders (${waiting})` : "Marketplace orders", iconKey: "orders" });
  }
  // Orders from the business's own Shopify store: once it is connected, and for whoever can connect it when Shopify is used here already.
  if (canOpen(session.tools, "/shopify-orders") && canRecordSale(session.roles) && !business?.practiceFilledAt) {
    const shopify = await shopifyMenu(session);
    if (shopify) roleFilteredNav.push({ href: "/shopify-orders", label: shopify.waiting > 0 ? `Shopify orders (${shopify.waiting})` : "Shopify orders", iconKey: "orders" });
  }
  const nav: NavEntry[] = platformAdmin
    ? [
        ...roleFilteredNav,
        ...saasSystems(await oneLoginSystems(session)).map(({ key, label, iconKey, links }) => ({ key, label, iconKey, links, href: links[0]?.href ?? key, external: true })),
        { href: "/platform-admin/shops", label: shopsWaiting > 0 ? `Shops (${shopsWaiting} waiting)` : "Shops", iconKey: "marketplace" },
        { href: "/platform-admin/marketplace-money", label: marketMoney > 0 ? `Marketplace money (${marketMoney} to do)` : "Marketplace money", iconKey: "clientMoney" },
        { href: "/platform-admin/clients", label: "Clients", iconKey: "clients" },
        { href: "/platform-admin/money", label: late > 0 ? `Money from clients (${late} late)` : "Money from clients", iconKey: "clientMoney" },
        { href: "/platform-admin/support", label: "Customer support", iconKey: "support" },
        { href: "/platform-admin", label: "Platform Admin", iconKey: "platformAdmin" },
      ]
    : roleFilteredNav;
  // "Gem Research Lab": a link out to the lab's own staff system. Shown only
  // when the server has an address for it (GEMLAB_STAFF_APP_URL), THIS
  // business has switched it on in Settings (off by default — every other
  // business merely sends stones to the lab), and the person can see
  // Certification at all. A plain link: the lab system has its own login.
  const navWithLab: NavEntry[] =
    labSystemUrl && !singleTools && business?.showGemLabStaffLink && canViewCertification(session.roles)
      ? insertAfter(nav, "/certification", {
          href: labSystemUrl,
          key: LAB_SYSTEM_NAV_KEY,
          label: "Gem Research Lab",
          iconKey: "labSystem",
          external: true,
        })
      : nav;
  // "GemLog Marketplace": a link out to the public marketplace, shown on the same
  // terms as the lab's above — an address, this business's own switch, and the
  // same people. It sits above the lab, which is a tenant of the platform.
  // The platform has its own sign-in. The platform owner already has it above.
  const navWithGemLog: NavEntry[] =
    gemLog && !singleTools && !platformAdmin && business?.showGemLogLink && canViewCertification(session.roles)
      ? insertAfter(navWithLab, "/certification", {
          href: gemLog,
          key: GEMLOG_NAV_KEY,
          label: "GemLog Marketplace",
          iconKey: "gemLog",
          external: true,
        })
      : navWithLab;
  // Only approved dealers have a trade room; the page itself checks again (src/lib/trade.ts).
  const navWithTrade =
    !singleTools && business?.tradeApprovedAt && canViewTradeRoom(session.roles)
      ? insertAfter(navWithGemLog, "/inventory", { href: "/trade", label: "Trade room", iconKey: "trade" })
      : navWithGemLog;
  // The way to everything about selling to the public; also a button on Inventory.
  const navWithMarketplace =
    !singleTools && canPublishItems(session.roles)
      ? insertAfter(navWithTrade, "/inventory", { href: "/inventory/marketplace", label: "Marketplace", iconKey: "marketplace" })
      : navWithTrade;
  const notice =
    trying && business?.trialEndsAt && session.roles.includes("OWNER") ? (
      <>
        Your free days of the full system last until {formatDateTime(business.trialEndsAt)}.{" "}
        <Link href="/settings/plan" className="font-medium underline">
          {business.askedPlan ? "See your order" : "Keep it"}
        </Link>
      </>
    ) : null;

  // On the marketplace's own address a seller stays in the marketplace: its frame and look, with only
  // what belongs to selling there. The whole system is at GemLog OS (src/lib/addresses.ts).
  if (await isMarketApart()) {
    const shop = session.tools.includes("shop");
    const sells = canPublishItems(session.roles) && canManageInventory(session.roles);
    const has = (href: string) => roleFilteredNav.find((item) => item.href === href);
    const tabs = !sells
      ? []
      : [
          ...(shop ? [{ href: "/my-shop", label: "My pieces" }, { href: "/my-shop/new", label: "Add a piece" }] : singleTools ? [] : [{ href: "/inventory/marketplace", label: "My pieces" }]),
          ...[has("/market-orders"), has("/inventory/marketplace/brands")].flatMap((item) => (item ? [{ href: item.href, label: item.href === "/market-orders" ? item.label.replace("Marketplace orders", "Orders") : item.label }] : [])),
          { href: "/certificates", label: "Certificates" },
          ...(shop ? [] : singleTools ? [] : [{ href: "/inventory/marketplace/shopify", label: "Shopify" }]),
          { href: "/notifications", label: unreadNotifications > 0 ? `News (${unreadNotifications})` : "News" },
          ...(shop && has("/settings") ? [{ href: "/settings", label: "Settings" }] : []),
        ];
    const os = gemLogUrl();
    return (
      <CurrencyProvider currency={session.currency}>
        <MarketShell stocked={await marketplaceCategories()}>
          <SellerBar name={session.businessName} tabs={tabs} osHref={os && !onlyFreeShop(session.tools) ? new URL("/dashboard", os).toString() : null} accounts={session.linkedAccounts} businessId={session.businessId} logoutAction={logout} />
          <div className="public-page seller-page mx-auto max-w-7xl px-4 pt-6 sm:px-6">
            {business?.practiceFilledAt && <p className="mb-5 text-[15px] font-semibold">Practice account. The people, sales and amounts here are made up.</p>}
            {notice && <p className="mb-5 text-[15px]">{notice}</p>}
            {children}
          </div>
        </MarketShell>
      </CurrencyProvider>
    );
  }

  // A free shop has one job, so its menu has only that: the pages it could open
  // but has no use for yet (staff, branches, messages) come with the next tool.
  const freeShop = onlyFreeShop(session.tools) && canPublishItems(session.roles);
  const freeShopNav: NavEntry[] = [
    ...["/my-shop", "/market-orders", "/certificates", "/settings"].flatMap((href) => navWithMarketplace.filter((item) => item.href === href)),
    ...(gemLog ? [{ href: gemLog, key: GEMLOG_NAV_KEY, label: "Marketplace", iconKey: "gemLog", external: true }] : []),
  ];
  const orderedNav = freeShop ? freeShopNav : applyNavOrder(navWithMarketplace, navOrder);
  const visibleNav = business?.simpleMenu && !singleTools ? withSimpleMenu(orderedNav) : orderedNav;

  // The way to the marketplace on every page, for whoever sells there; not twice, where the menu has a link already.
  const marketHref = !freeShop && (platformAdmin || business?.storefrontEnabled) && !visibleNav.some((item) => item.key === GEMLOG_NAV_KEY) ? gemLog : null;

  return (
    <AppShell
      nav={visibleNav}
      marketHref={marketHref}
      roleLabel={ROLE_LABELS[session.role]}
      staffName={session.name}
      unreadMessages={unreadMessages}
      unreadNotifications={unreadNotifications}
      isClockedIn={Boolean(openAttendanceLog)}
      showClockButton={!session.roles.includes("OWNER") && canOpen(session.tools, "/attendance")}
      logoutAction={logout}
      canEditNav={!freeShop && canEditNavOrder(session.roles)}
      updateNavOrderAction={updateNavOrder}
      linkedAccounts={session.linkedAccounts}
      currentBusinessId={session.businessId}
      businessName={session.businessName}
      businessLogoUrl={business?.logoUrl ?? null}
      practice={Boolean(business?.practiceFilledAt)}
      waitingShop={freeShop}
      notice={notice}
      showPushNudge={(!freeShop || business?.marketStatus === "WAITING") && !business?.practiceFilledAt && pushSubscriptionCount === 0 && session.roles.some((r) => r === "OWNER" || r === "ADMIN")}
    >
      <CurrencyProvider currency={session.currency}>{children}</CurrencyProvider>
    </AppShell>
  );
}
