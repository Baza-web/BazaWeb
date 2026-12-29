import { redirect } from "next/navigation";
import { requireSessionOrRedirect } from "@/lib/auth";
import { onMyShop } from "@/lib/listingHelp";

/** The helper belongs to a piece: this goes to where pieces are chosen. That page asks who may see it. */
export default async function ListingHelpPage() {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  redirect(onMyShop(session) ? "/my-shop" : "/inventory/marketplace");
}
