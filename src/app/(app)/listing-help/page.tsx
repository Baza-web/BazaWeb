import { redirect } from "next/navigation";
import { requireSessionOrRedirect } from "@/lib/auth";

/** The helper belongs to a piece: this goes to where pieces are chosen. That page asks who may see it. */
export default async function ListingHelpPage() {
  const session = await requireSessionOrRedirect();
  redirect(session.tools.includes("shop") ? "/my-shop" : "/inventory/marketplace");
}
