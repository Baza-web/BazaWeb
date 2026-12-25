import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { MarketHome } from "@/components/market/MarketHome";
import { parseMarketQuery } from "@/lib/marketSearch";
import { isMarketplaceHost } from "@/lib/storefront";

export async function generateMetadata(): Promise<Metadata> {
  if (!(await isMarketplaceHost())) return {};
  const title = "GemLog OS marketplace";
  const description = "Gems and jewellery from traders and shops. Message the seller and check lab certificates.";
  const images = [{ url: "/market/share.jpg", width: 1200, height: 630, alt: "GemLog in large letters on sapphire blue, with a cut sapphire. See the stone. Know the seller." }];
  return { metadataBase: new URL(`https://${(await headers()).get("host") ?? "localhost"}`), title, description, openGraph: { title, description, images }, twitter: { card: "summary_large_image" } };
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // The platform's own address (GEMFLOW_HOME_HOST) is the marketplace, for
  // everybody: a signed-in trader sees it too, with a link to their own shop.
  if (await isMarketplaceHost()) return <MarketHome query={parseMarketQuery(await searchParams)} />;
  redirect((await getSession()) ? "/dashboard" : "/login");
}
