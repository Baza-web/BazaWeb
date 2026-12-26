import type { ActiveSession } from "@/lib/auth";
import { brandShopName } from "@/lib/brandShops";
import { db } from "@/lib/db";
import { marketUrl } from "@/lib/externalApp";
import { shopOrdersWaiting } from "@/lib/marketOrders";
import { ROLE_LABELS } from "@/lib/rbac";
import { isMarketApart, marketplaceCategories } from "@/lib/storefront";
import { AppShell } from "@/components/AppShell";
import { CurrencyProvider } from "@/components/CurrencyProvider";
import { MarketShell } from "@/components/market/MarketShell";
import { SellerBar } from "@/components/market/SellerBar";
import { logout, updateNavOrder } from "./actions";

/** For somebody who runs one of the business's shops: that shop and its orders, in the marketplace's look there and in this one elsewhere. */
export async function ShopkeeperFrame({ session, brandId, children }: { session: ActiveSession; brandId: string; children: React.ReactNode }) {
  const [brand, waiting, unread, pushOn] = await Promise.all([
    db.brand.findFirstOrThrow({ where: { id: brandId }, select: { name: true, marketName: true, marketLogoUrl: true } }),
    shopOrdersWaiting(session.businessId, brandId),
    db.notification.count({ where: { staffId: session.staffId, readAt: null } }),
    db.pushSubscription.count({ where: { staffId: session.staffId } }),
  ]);
  const name = brandShopName(brand);
  const orders = waiting > 0 ? `Orders (${waiting})` : "Orders";
  if (await isMarketApart()) {
    const tabs = [
      { href: "/my-shop", label: "My pieces" },
      { href: "/my-shop/new", label: "Add a piece" },
      { href: "/market-orders", label: orders },
      { href: "/notifications", label: unread > 0 ? `News (${unread})` : "News" },
      { href: "/account", label: "Password" },
    ];
    return (
      <CurrencyProvider currency={session.currency}>
        <MarketShell stocked={await marketplaceCategories()}>
          <SellerBar name={name} tabs={tabs} osHref={null} accounts={session.linkedAccounts} businessId={session.businessId} logoutAction={logout} />
          <div className="public-page seller-page mx-auto max-w-7xl px-4 pt-6 sm:px-6">{children}</div>
        </MarketShell>
      </CurrencyProvider>
    );
  }
  const market = marketUrl();
  return (
    <AppShell
      nav={[
        { href: "/my-shop", label: "My shop", iconKey: "marketplace" },
        { href: "/market-orders", label: orders, iconKey: "orders" },
        ...(market ? [{ href: market, label: "Marketplace", iconKey: "gemLog", external: true }] : []),
      ]}
      marketHref={null}
      roleLabel={ROLE_LABELS[session.role]}
      staffName={session.name}
      unreadMessages={0}
      unreadNotifications={unread}
      isClockedIn={false}
      showClockButton={false}
      showInbox={false}
      logoutAction={logout}
      canEditNav={false}
      updateNavOrderAction={updateNavOrder}
      linkedAccounts={session.linkedAccounts}
      currentBusinessId={session.businessId}
      businessName={name}
      businessLogoUrl={brand.marketLogoUrl}
      practice={false}
      waitingShop
      notice={null}
      showPushNudge={pushOn === 0}
    >
      <CurrencyProvider currency={session.currency}>{children}</CurrencyProvider>
    </AppShell>
  );
}
