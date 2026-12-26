import Link from "next/link";
import { Certificate, Diamond, Storefront } from "@/components/icons";
import type { ActiveSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { gemLogUrl } from "@/lib/externalApp";
import { canManageIntegrations, canPublishItems } from "@/lib/rbac";
import { onlyFreeShop } from "@/lib/tools";

/**
 * One GemLogOS account, three parts: the business, its shop on the marketplace
 * and its certificates. Each tile says how that part stands and leads to it.
 */
export async function ThreeParts({ session, here }: { session: ActiveSession; here: "business" | "marketplace" }) {
  const free = onlyFreeShop(session.tools);
  // Single tools have their own start page (ToolsHome).
  if (!canPublishItems(session.roles) || (session.tools.length > 0 && !free)) return null;
  const businessId = session.businessId;
  const [business, stock, shown, certificates, reports] = await Promise.all([
    db.business.findUniqueOrThrow({ where: { id: businessId }, select: { marketStatus: true, storefrontEnabled: true, practiceFilledAt: true, sellerDetailsAt: true } }),
    db.inventoryItem.count({ where: { status: { not: "SOLD" } } }),
    db.inventoryItem.count({ where: { visibility: "PUBLIC", status: "IN_STOCK", quantity: { gt: 0 }, marketBlockedNote: null } }),
    db.gemLabCertificateLink.count({ where: { businessId } }),
    db.stoneReport.count({ where: { businessId } }),
  ]);
  const market = !business.practiceFilledAt && business.marketStatus === "APPROVED" && business.storefrontEnabled;
  const papers = certificates + reports;
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const os = gemLogUrl();
  const parts = [
    {
      key: "business",
      Icon: Diamond,
      name: "Business",
      says: free ? "Stock, QR stickers, sales and accounts. Not switched on yet." : `${count(stock, "piece")} in your stock`,
      href: free ? (canManageIntegrations(session.roles) ? "/settings/plan" : null) : here === "business" ? "/inventory" : os ? new URL("/dashboard", os).toString() : "/dashboard",
    },
    {
      key: "marketplace",
      Icon: Storefront,
      name: "Marketplace",
      says: business.practiceFilledAt
        ? "Practice pieces are never shown to buyers"
        : market
          ? `Buyers see ${count(shown, "piece")}`
          : business.marketStatus === "WAITING"
            ? business.sellerDetailsAt
              ? "We are looking at your business details"
              : "Send your business details to be approved"
            : business.marketStatus === "HIDDEN"
              ? "Something is missing. Open it to see what"
              : "Your public shop is closed",
      href: free ? "/my-shop" : "/inventory/marketplace",
    },
    { key: "certificates", Icon: Certificate, name: "Certificates", says: papers > 0 ? `${count(papers, "certificate or report", "certificates and reports")} kept here` : "Keep your lab papers here", href: "/certificates" },
  ];
  return (
    <nav aria-label="Your GemLogOS account" className="grid gap-3 sm:grid-cols-3">
      {parts.map(({ key, Icon, name, says, href }) => {
        const inside = (
          <>
            <Icon size={22} className="mt-0.5 shrink-0 text-brand-700" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block font-semibold text-ink-900">{name}</span>
              <span className="block text-sm leading-snug text-stone-600">{says}</span>
            </span>
          </>
        );
        const look = "card flex min-h-[44px] items-start gap-3 !p-4";
        return href ? (
          <Link key={key} href={href} className={`${look} hover:border-stone-400`}>
            {inside}
          </Link>
        ) : (
          <div key={key} className={look}>
            {inside}
          </div>
        );
      })}
    </nav>
  );
}
