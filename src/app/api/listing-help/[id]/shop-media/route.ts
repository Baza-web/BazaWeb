import { requireSession } from "@/lib/auth";
import { findForHelp } from "@/lib/listingHelp";
import { canRunShop, isShopkeeper } from "@/lib/myShop";
import { shopMedia } from "@/lib/shopMedia";
import { tooMany } from "@/lib/visitorLimit";

export const dynamic = "force-dynamic";

/** `?photo=0` or `?video`: what the Shopify shop shows of this piece, for the photo editor and the turning view. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const no = (status: number) => new Response(null, { status });
  const session = await requireSession({ shopkeeper: true }).catch(() => null);
  if (!session) return no(401);
  if (!canRunShop(session) && !isShopkeeper(session)) return no(403);
  const query = new URL(request.url).searchParams;
  const n = Number(query.get("photo") || NaN);
  const what = query.has("video") ? "video" : Number.isInteger(n) && n >= 0 && n < 20 ? n : null;
  if (what === null) return no(400);
  const item = await findForHelp(session, (await params).id);
  if (!item) return no(404);
  if (tooMany(`shop-media:${session.businessId}`, 600)) return no(429);
  return (await shopMedia(session.businessId, item.id, what).catch(() => null)) ?? no(404);
}
