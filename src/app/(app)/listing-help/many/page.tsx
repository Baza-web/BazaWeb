import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { askingPrice } from "@/lib/currency";
import { db } from "@/lib/db";
import { helpLeft, onMyShop, orderState } from "@/lib/listingHelp";
import { leftWords, stonesLeft } from "@/lib/listingHelpRules";
import { isShopkeeper, ordersSession, ownPieces } from "@/lib/myShop";
import { formatMoney } from "@/lib/utils";
import { ReadyMany } from "./ReadyMany";

export const metadata = { title: "White photos and 360 views" };

/** Longer than this helps nobody: the ones that are ready leave the list, and the next ones come. */
const MOST = 200;

/** Pieces that follow Shopify, made ready one after the other: a white first photo and a view to turn, from the photo and video they have there. */
export default async function ManyPage() {
  const session = await ordersSession();
  if (!session) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const where = { ...ownPieces(session), status: "IN_STOCK" as const, visibility: { not: "SHOP" as const }, images: { isEmpty: false }, shopifyStone: { is: { shelf: { active: true } } } };
  // The dearest first: those gain most from a good photo.
  const list = (category: Prisma.InventoryItemWhereInput["category"]) =>
    db.inventoryItem.findMany({
      where: { ...where, category, OR: [{ ownCover: null }, { spinFiles: { isEmpty: true } }] },
      select: { id: true, name: true, category: true, images: true, ownCover: true, spinFiles: true, sellingPrice: true, priceCurrency: true, sellingPriceCurrency: true },
      orderBy: [{ sellingPrice: "desc" }, { id: "asc" }],
      take: MOST,
    });
  const [stones, others, all, left, order] = await Promise.all([
    list("LOOSE_STONE"), // before the jewellery: these are the ones with videos
    list({ not: "LOOSE_STONE" }),
    db.inventoryItem.count({ where }),
    helpLeft(session.businessId),
    orderState(session),
  ]);
  const pieces = [...stones, ...others].slice(0, MOST).map((i) => {
    const price = askingPrice(i, session.currency);
    return { id: i.id, name: i.name, loose: i.category === "LOOSE_STONE", photos: i.images.filter((src) => src !== i.ownCover), price: price && formatMoney(price.amount, price.currency), hasCover: i.ownCover !== null, hasSpin: i.spinFiles.length > 0 };
  });
  const back = onMyShop(session) || isShopkeeper(session) ? "/my-shop" : "/inventory/marketplace";

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <Link href={back} className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 hover:underline">
          {back === "/my-shop" ? "Back to my shop" : "Marketplace"}
        </Link>
        <h1 className="page-title">White photos and 360 views</h1>
        <p className="mt-1 text-sm text-stone-600">
          We take the photo and the video each piece has in your Shopify shop, and make a first photo on white and a view buyers can turn. You look at every one before buyers see it. Nothing changes in Shopify.
        </p>
      </div>
      {pieces.length === 0 ? (
        <p className="card text-sm text-stone-600">{all > 0 ? "Every piece from Shopify has its white photo and its turning view." : "There are no pieces from Shopify on the marketplace yet. Bring in a collection first."}</p>
      ) : (
        <ReadyMany pieces={pieces} left={leftWords(left)} stones={stonesLeft(left)} mayOrder={order === "can"} />
      )}
    </div>
  );
}
