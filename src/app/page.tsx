import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import { GemflowLanding } from "@/components/GemflowLanding";

export default async function Home() {
  const session = await getSession();
  if (session) {
    redirect("/dashboard");
  }

  // Set by middleware (see src/middleware.ts) when GEMFLOW_HOME_HOST matches
  // this request's exact Host header — the platform's own marketing domain,
  // not any one tenant's subdomain.
  const isGemflowHome = (await headers()).get("x-gemflow-home") === "1";
  if (isGemflowHome) {
    return <GemflowLanding />;
  }

  redirect("/login");
}
