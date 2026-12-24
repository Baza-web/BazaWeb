import Link from "next/link";
import { notFound } from "next/navigation";
import { ListingDetail } from "@/components/market/ListingDetail";
import { MARKET_PAGE } from "@/components/market/look";
import { ViewerCurrencySwitch } from "@/components/ViewerCurrencySwitch";
import { ArrowLeft } from "@/components/icons";
import { publicItem, resolveStorefrontBusiness } from "@/lib/storefront";
import { viewerMoney } from "@/lib/viewerCurrency";

export default async function StorefrontItemPage({ params }: { params: Promise<{ sku: string }> }) {
  const { sku } = await params;
  const business = await resolveStorefrontBusiness();
  if (!business) notFound();
  // This shop's own pieces only, and never one that isn't public: the SKU alone decides nothing.
  const item = await publicItem({ businessId: business.id, sku });
  if (!item) notFound();
  const viewer = await viewerMoney();

  return (
    <div className={MARKET_PAGE}>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Link href="/shop" className="flex min-h-[44px] items-center gap-1.5 text-[15px] text-paper-muted hover:text-paper-ink hover:underline">
            <ArrowLeft size={16} aria-hidden="true" />
            Back to {business.name}
          </Link>
          {item.price && <ViewerCurrencySwitch current={viewer.currency} />}
        </div>
        <ListingDetail item={item} viewer={viewer} shopHref="/shop" />
      </main>
    </div>
  );
}
