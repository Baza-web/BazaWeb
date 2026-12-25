import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { GemflowLanding } from "@/components/GemflowLanding";
import { getSession } from "@/lib/auth";
import { MarketHome } from "@/components/market/MarketHome";
import { parseMarketQuery } from "@/lib/marketSearch";
import { isMarketplaceHost } from "@/lib/storefront";

/** GemLog OS's own address, once the marketplace has a different one (src/middleware.ts). */
const isGemLogOsHost = async () => (await headers()).get("x-gemflow-os") === "1";

export async function generateMetadata(): Promise<Metadata> {
  if (await isGemLogOsHost()) return { title: "GemLog OS", description: "The system for gem traders and jewellers: stock, sales, accounts and staff in one place." };
  if (!(await isMarketplaceHost())) return {};
  const title = "GemLog Marketplace";
  const description = "Gems and jewellery from traders and shops. Message the seller and check lab certificates.";
  const images = [{ url: "/market/share.jpg", width: 1200, height: 630, alt: "Light passes through a cut stone and leaves it as seven coloured rays, one to each gem. See the stone. Know the seller." }];
  return { metadataBase: new URL(`https://${(await headers()).get("host") ?? "localhost"}`), title, description, openGraph: { title, description, images }, twitter: { card: "summary_large_image" } };
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // The marketplace is for everybody: a signed-in trader sees it too, with a link to their own shop.
  if (await isMarketplaceHost()) return <MarketHome query={parseMarketQuery(await searchParams)} />;
  if (await getSession()) redirect("/dashboard");
  if (await isGemLogOsHost()) return <GemflowLanding />;
  redirect("/login");
}
