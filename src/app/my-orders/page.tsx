import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FieldForm } from "@/components/FieldForm";
import { GemflowMark } from "@/components/GemflowLogo";
import { MarketShell } from "@/components/market/MarketShell";
import { PRIMARY, SECONDARY } from "@/components/market/look";
import { requireBuyer } from "@/lib/buyer";
import { asCurrency } from "@/lib/currency";
import { stateWords } from "@/lib/marketOrderRules";
import { buyerOrders } from "@/lib/marketOrders";
import { isMarketplaceHost, marketplaceCategories } from "@/lib/storefront";
import { formatDate, formatMoney } from "@/lib/utils";
import { signOut } from "./actions";

export const metadata: Metadata = { title: "My orders", robots: { index: false } };

export default async function MyOrdersPage() {
  if (!(await isMarketplaceHost())) notFound();
  const buyer = await requireBuyer("/my-orders");
  const [orders, stocked] = await Promise.all([buyerOrders(buyer.id), marketplaceCategories()]);
  return (
    <MarketShell stocked={stocked}>
      <div className="mx-auto max-w-3xl px-4 pt-6 sm:px-6 lg:pt-10">
        <h1 className="text-3xl font-bold leading-[1.05] tracking-tight sm:text-5xl">My orders</h1>
        {orders.length === 0 ? (
          <div className="mt-6 border border-paper-ink p-5">
            <p className="leading-relaxed">You haven&apos;t ordered anything yet.</p>
            <Link href="/" className={`${PRIMARY} mt-4`}>Look at the pieces</Link>
          </div>
        ) : (
          <ul className="mt-6 border-t border-paper-ink">
            {orders.map((o) => {
              const now = stateWords(o, "BUYER");
              return (
                <li key={o.id} className="border-b border-paper-line">
                  <Link href={`/my-orders/${o.id}`} className="flex items-center gap-4 py-4 hover:bg-paper-pale">
                    <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden bg-paper-pale">
                      {o.itemImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={o.itemImage} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <GemflowMark size={28} tone="light" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold leading-snug [overflow-wrap:anywhere]">{o.itemName}</span>
                      <span className="block text-[15px] text-paper-muted [overflow-wrap:anywhere]">{o.business.name}, {formatDate(o.createdAt)}</span>
                      <span className="block text-[15px]">
                        <strong>{formatMoney(o.amount, asCurrency(o.currency))}</strong>
                        <span className={`ml-3 ${now.tone === "act" ? "font-bold text-paper-red" : ""}`}>{now.title}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
          <span className="[overflow-wrap:anywhere]">Signed in as {buyer.email}</span>
          <FieldForm action={signOut} submit="Sign out" pending="Signing out…" buttonClassName={SECONDARY}>
            {null}
          </FieldForm>
        </div>
      </div>
    </MarketShell>
  );
}
