import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { MarketHome } from "@/components/market/MarketHome";
import { parseMarketQuery } from "@/lib/marketSearch";
import { isMarketplaceHost } from "@/lib/storefront";

export async function generateMetadata(): Promise<Metadata> {
  if (!(await isMarketplaceHost())) return {};
  return { title: "GemLog OS marketplace", description: "Gems and jewellery from traders and shops. Message the seller and check lab certificates." };
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // The platform's own address (GEMFLOW_HOME_HOST) is the marketplace, for
  // everybody: a signed-in trader sees it too, with a link to their own shop.
  if (await isMarketplaceHost()) return <MarketHome query={parseMarketQuery(await searchParams)} />;
  redirect((await getSession()) ? "/dashboard" : "/login");
}
