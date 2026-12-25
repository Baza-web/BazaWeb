import type { Metadata } from "next";
import { headers } from "next/headers";
import { GemflowLanding } from "@/components/GemflowLanding";

export async function generateMetadata(): Promise<Metadata> {
  const title = "About GemLog OS";
  const description = "Stock, sales, accounts, staff and the workshop of a jewellery business, in one place.";
  const images = [{ url: "/market/share.jpg", width: 1200, height: 630, alt: "GemLog in large letters on sapphire blue, with a cut sapphire." }];
  return { metadataBase: new URL(`https://${(await headers()).get("host") ?? "localhost"}`), title, description, openGraph: { title, description, images }, twitter: { card: "summary_large_image" } };
}

export default function AboutPage() {
  return <GemflowLanding />;
}
