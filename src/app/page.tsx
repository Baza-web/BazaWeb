import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import { GemflowMarketplace } from "@/components/GemflowMarketplace";
import { listMarketplaceListings } from "@/lib/storefront";

export default async function Home() {
  const session = await getSession();
  if (session) {
    redirect("/dashboard");
  }

  // Set by middleware (see src/middleware.ts) when GEMFLOW_HOME_HOST matches
  // this request's exact Host header — the platform's own marketing domain,
  // not any one tenant's subdomain. Shows the cross-tenant marketplace here
  // (the platform's own public storefront); the marketing pitch that used to
  // live at this exact root moved to /about.
  const isGemflowHome = (await headers()).get("x-gemflow-home") === "1";
  if (isGemflowHome) {
    const listings = await listMarketplaceListings();
    return <GemflowMarketplace listings={listings} />;
  }

  redirect("/login");
}
