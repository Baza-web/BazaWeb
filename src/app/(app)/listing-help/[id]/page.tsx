import Link from "next/link";
import { notFound } from "next/navigation";
import { HelpProvider } from "@/components/listing-help/HelpContext";
import { OrderStones } from "@/components/listing-help/OrderStones";
import { SharePosts } from "@/components/listing-help/SharePosts";
import { askingPrice } from "@/lib/currency";
import { db } from "@/lib/db";
import { marketUrl } from "@/lib/externalApp";
import { countedFor, findForHelp, helpFor, onMyShop } from "@/lib/listingHelp";
import { factsOf, stillTrue, type ListingWords } from "@/lib/listingWords";
import { isShopkeeper, ordersSession } from "@/lib/myShop";
import { followsShopify } from "@/lib/shopifyShelf";
import { publicItem } from "@/lib/storefront";
import { formatMoney } from "@/lib/utils";
import { CoverForm } from "./CoverForm";
import { ListingForm } from "./ListingForm";
import { SpinForm } from "./SpinForm";

export const metadata = { title: "Photos and words" };

const DONE: Record<string, string> = {
  added: "Added to your shop.",
  saved: "Saved.",
  asked: "The owner has been asked to approve it.",
};

/** One piece made ready to sell: its photos and words, and what to post about it. */
export default async function ListingHelpPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const session = await ordersSession();
  if (!session) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const [{ id }, { done = "" }] = await Promise.all([params, searchParams]);
  const item = await findForHelp(session, id);
  if (!item) notFound();
  const keeper = isShopkeeper(session);
  const shopify = session.tools.includes("shop") ? null : await followsShopify(session.businessId, item.id);
  // On My shop the piece's own page has all of this, except for a piece that follows Shopify: that has no such page.
  const shop = onMyShop(session) && !shopify;
  const [help, had, shown, waiting] = await Promise.all([
    helpFor(session, { itemId: item.id }),
    countedFor(session.businessId, { itemId: item.id }),
    publicItem({ id: item.id }),
    shop || keeper ? null : db.editRequest.findFirst({ where: { entityType: "INVENTORY", entityId: item.id, status: "PENDING" }, select: { id: true } }),
  ]);
  const saved = had && had !== "used" ? (had.words as ListingWords | null) : null;
  const { note: _, ...facts } = factsOf(item, saved);
  const words = stillTrue(saved, factsOf(item, saved));
  const market = marketUrl();
  const link = shown && market ? new URL(`/listing/${item.id}`, market).toString() : null;
  const price = item.publicShowPrice ? askingPrice(item, session.currency) : null;
  const back = keeper && shopify ? { href: "/my-shop", name: "Back to my shop" } : shop ? { href: `/my-shop/${item.id}`, name: "Change this piece" } : { href: `/inventory/${item.id}`, name: "Open the item" };

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <Link href={back.href} className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 hover:underline">
          {back.name}
        </Link>
        <h1 className="page-title [overflow-wrap:anywhere]">{item.name}</h1>
      </div>
      {DONE[done] && (
        <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">
          {DONE[done]} {done === "added" && (link ? "Buyers can see it now." : "Buyers can see it when your shop is approved and open.")}
        </p>
      )}
      <HelpProvider key={`${item.updatedAt.getTime()}`} help={help}>
        {shop ? null : shopify ? (
          <p className="card text-sm text-stone-700">
            {keeper ? `Photos, name, text and price of this piece come from the Shopify shop of ${session.businessName}. Ask them to change it there, and it changes here by itself.` : "Photos, name and text of this piece come from your Shopify shop."}{" "}
            <a href={shopify.link} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline">
              See it there
            </a>
          </p>
        ) : waiting ? (
          <p className="card text-sm text-stone-700">A change to this piece is waiting for approval, so its photos and words can&apos;t be changed until that is decided.</p>
        ) : (
          <ListingForm id={item.id} images={item.images} name={item.name} about={item.onlineDescription} facts={facts} />
        )}
        {shopify && <CoverForm id={item.id} photos={item.images.filter((src) => src !== item.ownCover)} cover={item.images[0] === item.ownCover ? item.ownCover : null} loose={item.category === "LOOSE_STONE"} />}
        {!shop && <SpinForm id={item.id} shopify={shopify !== null} had={item.spinFiles.length > 0 ? { files: item.spinFiles, full: item.spinFull } : null} />}
        <section className="card space-y-4" aria-labelledby="share">
          <div>
            <h2 id="share" className="section-title">
              Tell people about it
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              Copy the text, save the photo and post it yourself.{!link && " The link to the piece is added once buyers can see it."}
            </p>
          </div>
          {(shop || shopify || waiting) && <OrderStones />}
          <SharePosts words={words} price={price && formatMoney(price.amount, price.currency)} link={link} photo={item.images[0] ?? null} />
          {!help.words && !words && <p className="text-sm text-stone-600">Writing the posts for you isn&apos;t switched on yet. You can still make a new background for your photos.</p>}
          {item.images[0] && (
            <a href={item.images[0]} download={`${item.sku}.jpg`} target="_blank" rel="noreferrer" className="btn-secondary min-h-[44px]">
              Save the first photo
            </a>
          )}
        </section>
      </HelpProvider>
      <Link href={shop ? "/my-shop/new" : keeper ? "/my-shop" : "/inventory/marketplace"} className="btn-secondary min-h-[48px] w-full text-base sm:w-auto sm:px-8">
        {shop ? "Add the next piece" : "Choose the next piece"}
      </Link>
    </div>
  );
}
