import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { GemflowMark } from "@/components/GemflowLogo";
import { ShopFaceFields } from "@/components/market/ShopFaceFields";
import { SELLER_ROW, SellerDetailsForm } from "@/components/market/SellerDetailsForm";
import { ThreeParts } from "@/components/ThreeParts";
import { SubmitButton } from "@/components/SubmitButton";
import { ownShops, type OwnShop } from "@/lib/brandShopAdmin";
import { askingPrice, type Price } from "@/lib/currency";
import { FREE_SHOP_PIECES, onlyFreeShop } from "@/lib/tools";
import { db } from "@/lib/db";
import { marketUrl } from "@/lib/externalApp";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { PROMISED } from "@/lib/marketStock";
import { countPieces, isShopkeeper, ownPieces, pieceLimit, shopSession } from "@/lib/myShop";
import { photoAt } from "@/lib/shopifyStones";
import { canManageIntegrations } from "@/lib/rbac";
import { formatMoney } from "@/lib/utils";
import { WHATSAPP_HELP } from "@/lib/whatsappNumber";
import { movePiece, saveMyFace, saveShopDetails } from "./actions";
import { NotForYou } from "./NotForYou";

export const metadata = { title: "My shop" };

/** Newest first; a shop with more than this has the stock part too, where it can search. */
const SHOWN = 200;

const DONE: Record<string, string> = {
  added: "Added to your shop.",
  changed: "Saved.",
  hide: "Hidden. Buyers can't see it now.",
  show: "Buyers can see it again.",
  sold: "Marked as sold. Well done!",
  "sold-one": "One less for sale.",
  back: "Back in your shop.",
  deleted: "Deleted.",
  asked: "The owner has been asked to delete it.",
  details: "Shop details saved.",
};
const NOT_DONE: Record<string, string> = {
  gone: "That piece can't be changed here any more.",
  full: "Your shop is full, so it can't come back yet. Mark another piece as sold first.",
  "full-show": `A free shop shows ${FREE_SHOP_PIECES} pieces at a time. Hide another one first.`,
  "not-deleted": "This piece has records in your stock, so it can't be deleted. Hide it instead.",
};

export default async function MyShopPage({ searchParams }: { searchParams: Promise<{ done?: string; q?: string }> }) {
  const session = await shopSession();
  if (!session) return <NotForYou />;
  const { done = "", q = "" } = await searchParams;
  const limit = pieceLimit(session);
  const keeper = isShopkeeper(session);
  const words = q.trim().slice(0, 60);
  const mine: Prisma.InventoryItemWhereInput = { AND: [ownPieces(session), words ? { OR: [{ name: { contains: words, mode: "insensitive" } }, { sku: { contains: words, mode: "insensitive" } }] } : {}] };
  const [shop, business, items, count, kept] = await Promise.all([
    keeper ? ownShops(session.businessId, session.shopBrandId!).then((shops) => shops[0]) : null,
    db.business.findUniqueOrThrow({
      where: { id: session.businessId },
      select: { name: true, slug: true, logoUrl: true, marketNote: true, storefrontEnabled: true, whatsappContactNumber: true, practiceFilledAt: true, returnDays: true, trialEndsAt: true, askedPlan: true, ...SELLER_ROW },
    }),
    db.inventoryItem.findMany({
      where: { ...mine, status: { in: ["IN_STOCK", "SOLD"] }, saleItems: { none: {} } },
      include: { shopifyStone: { select: { shelf: { select: { active: true } } } } },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: SHOWN,
    }),
    countPieces(session),
    db.inventoryItem.findMany({
      where: { ...mine, status: "RESERVED", marketOrders: { some: PROMISED } },
      include: { marketOrders: { where: PROMISED, orderBy: { createdAt: "asc" }, select: { id: true, number: true } } },
      orderBy: { updatedAt: "desc" },
      take: SHOWN,
    }),
  ]);
  const forSale = items.filter((i) => i.status === "IN_STOCK");
  const sold = items.filter((i) => i.status === "SOLD");
  const shown = forSale.filter((i) => i.visibility === "PUBLIC" && i.quantity > 0 && i.marketBlockedNote === null).length;
  const live = business.marketStatus === "APPROVED" && business.storefrontEnabled && !business.practiceFilledAt;
  const market = marketUrl();
  const full = limit !== null && count >= limit;
  const owner = session.roles.includes("OWNER");

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="page-title [overflow-wrap:anywhere]">{shop?.name ?? "My shop"}</h1>
          <p className="mt-1 text-sm text-stone-600">
            {limit === null ? `${count} ${count === 1 ? "piece" : "pieces"}` : `${count} of ${limit} pieces`}
          </p>
        </div>
        {!full && (
          <Link href="/my-shop/new" className="btn-primary min-h-[48px] w-full px-6 text-base sm:w-auto">
            Add a piece
          </Link>
        )}
      </div>

      {DONE[done] && (
        <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">
          {DONE[done]}
        </p>
      )}
      {NOT_DONE[done] && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {NOT_DONE[done]}
        </p>
      )}

      {shop ? (
        <KeeperState shop={shop} open={live} business={business.name} />
      ) : (
        <ShopState business={business} pieces={count} shown={shown} link={live && shown > 0 && market ? `${market.replace(/\/$/, "")}/shops/${business.slug}` : null} />
      )}
      {owner && !business.practiceFilledAt && <SellerDetailsForm seller={business} />}

      {full && (
        <p className="card text-sm text-stone-700">
          Your free shop is full. Mark a piece as sold or delete one to add another, or{" "}
          {owner ? (
            <Link href="/settings/plan" className="font-medium text-brand-700 underline">
              get the full system
            </Link>
          ) : (
            "ask the owner to get the full system"
          )}
          , where there is no limit.
        </p>
      )}

      {owner && onlyFreeShop(session.tools) && !full && live && (
        <p className="card text-sm text-stone-700">
          {business.askedPlan
            ? "We have your order for the full system, and write to you about paying. "
            : business.trialEndsAt
              ? "Your free days of the full system are over. Everything you wrote there is kept. "
              : "Do you want to keep stock, print QR stickers and write invoices too? "}
          <Link href="/settings/plan" className="font-medium text-brand-700 underline">
            {business.askedPlan ? "See your order" : business.trialEndsAt ? "Open it again" : "Try the full system free"}
          </Link>
        </p>
      )}

      {(words || count > 40) && (
        <form role="search" className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <label className="label" htmlFor="find-piece">
              Find a piece
            </label>
            <input id="find-piece" name="q" type="search" maxLength={60} defaultValue={words} className="input min-h-[44px]" placeholder="Name or number" />
          </div>
          <button type="submit" className="btn-secondary min-h-[44px]">
            Find
          </button>
          {words && (
            <Link href="/my-shop" className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 underline">
              Show all
            </Link>
          )}
        </form>
      )}
      {words && forSale.length + kept.length + sold.length === 0 && <p className="card text-sm text-stone-600">Nothing found for “{words}”.</p>}

      {forSale.length > 0 && (
        <section aria-labelledby="for-sale">
          <h2 id="for-sale" className="section-title mb-3">
            For sale
          </h2>
          <ul className="card divide-y divide-stone-100 !p-0">
            {forSale.map((item) => (
              <li key={item.id} className="p-4">
                <PieceLine item={item} price={item.publicShowPrice ? askingPrice(item, session.currency) : null} note={item.marketBlockedNote !== null ? `We took it off the marketplace: ${item.marketBlockedNote}` : item.visibility === "PUBLIC" ? null : "Hidden from buyers"} />
                {item.marketBlockedNote !== null && (
                  <p className="mt-2 text-sm text-stone-600">
                    Put it right, then{" "}
                    <Link href="/help?product=gemlog-os" className="font-medium text-brand-700 underline">
                      write to us
                    </Link>
                    , and we look at it again.
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {!(keeper && item.shopifyStone?.shelf.active) && (
                    <Link href={`/my-shop/${item.id}`} className="btn-secondary min-h-[44px]">
                      Change<span className="sr-only">: {item.name}</span>
                    </Link>
                  )}
                  <Link href={`/listing-help/${item.id}`} className="btn-secondary min-h-[44px]">
                    {keeper && item.shopifyStone?.shelf.active ? "Turning view and posts" : "Share"}<span className="sr-only">: {item.name}</span>
                  </Link>
                  {!keeper && <Move id={item.id} what="sold" label={item.quantity > 1 ? "Sold one" : "Sold"} name={item.name} />}
                  <Move id={item.id} what={item.visibility === "PUBLIC" ? "hide" : "show"} label={item.visibility === "PUBLIC" ? "Hide" : "Show"} name={item.name} />
                </div>
              </li>
            ))}
          </ul>
          {items.length === SHOWN && <p className="mt-2 text-sm text-stone-600">Showing the newest {SHOWN}.</p>}
        </section>
      )}

      {kept.length > 0 && (
        <section aria-labelledby="kept">
          <h2 id="kept" className="section-title mb-3">
            Kept for a buyer
          </h2>
          <ul className="card divide-y divide-stone-100 !p-0">
            {kept.map((item) => (
              <li key={item.id} className="p-4">
                <PieceLine item={item} price={item.publicShowPrice ? askingPrice(item, session.currency) : null} note={null} />
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.marketOrders.map((o) => (
                    <Link key={o.id} href={`/market-orders/${o.id}`} className="btn-secondary min-h-[44px]">
                      Open order {o.number}
                    </Link>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sold.length > 0 && (
        <details className="card">
          <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-ink-900">Sold ({sold.length})</summary>
          <ul className="divide-y divide-stone-100">
            {sold.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <PieceLine item={item} price={null} note={null} />
                {!keeper && <Move id={item.id} what="back" label="Put it back" name={item.name} />}
              </li>
            ))}
          </ul>
        </details>
      )}

      {canManageIntegrations(session.roles) && (
        <section className="card" aria-labelledby="shop-details">
          <h2 id="shop-details" className="section-title mb-4">
            Shop details
          </h2>
          <FieldForm action={saveShopDetails} submit="Save" pending="Saving…" className="public-form space-y-4" buttonClassName="btn-primary" errorClassName="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            <div>
              <label className="label" htmlFor="shop-whatsapp">
                WhatsApp number buyers write to
              </label>
              <input id="shop-whatsapp" name="whatsapp" type="tel" className="input max-w-sm" required maxLength={24} autoComplete="tel" defaultValue={business.whatsappContactNumber ? `+${business.whatsappContactNumber}` : ""} aria-describedby="shop-whatsapp-help whatsapp-problem" />
              <p id="shop-whatsapp-help" className="mt-1 text-sm text-stone-600">
                {WHATSAPP_HELP}
              </p>
              <FieldError name="whatsapp" />
            </div>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-900">
              <input type="checkbox" name="open" defaultChecked={business.storefrontEnabled} className="h-5 w-5 shrink-0 rounded border-stone-300" />
              My shop is open. Untick it to close for a while; nothing is deleted.
            </label>
          </FieldForm>
          <p className="mt-4 text-sm text-stone-600">
            {business.returnDays === null ? "You haven't said whether you take pieces back. " : "To change what you promise about sending a piece back, "}
            <Link href="/market-orders#returns" className="font-medium text-brand-700 underline">
              {business.returnDays === null ? "Say it on Marketplace orders" : "open Marketplace orders"}
            </Link>
            .
          </p>
          <p className="mt-2 text-sm text-stone-600">
            How buyers can pay you, how you send and your own terms:{" "}
            <Link href="/market-orders#policies" className="font-medium text-brand-700 underline">
              your shop&apos;s policies
            </Link>
            .
          </p>
          <p className="mt-2 text-sm text-stone-600">
            {business.logoUrl ? "To change your logo, " : "No logo yet. To add one, "}
            <Link href="/settings" className="font-medium text-brand-700 underline">
              open Settings
            </Link>
            .
          </p>
        </section>
      )}

      {shop && (
        <section className="card" aria-labelledby="face">
          <h2 id="face" className="section-title mb-4">
            How buyers see your shop
          </h2>
          <FieldForm action={saveMyFace} submit="Save" pending="Saving…" className="public-form space-y-4" buttonClassName="btn-primary min-h-[48px] w-full px-6 sm:w-auto" errorClassName="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            <ShopFaceFields shop={shop} />
          </FieldForm>
        </section>
      )}

      {keeper && (
        <p className="text-sm text-stone-600">
          Did you sell a piece yourself? Hide it and tell {business.name}, so that they write the invoice.
        </p>
      )}

      {!keeper && <ThreeParts session={session} here="marketplace" />}

      {limit !== null && (
        <section className="card" aria-labelledby="more-than-a-shop">
          <h2 id="more-than-a-shop" className="section-title">
            When your shop grows
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-stone-600">
            We can add your full stock list, QR stickers, sales and invoices, customers and accounts to this same account. Your pieces stay as they are, and there is no limit on how many. These parts are paid; we agree the price with you first.
          </p>
          <Link href="/help?product=gemlog-os" className="btn-secondary mt-4 min-h-[44px]">
            Ask about it
          </Link>
        </section>
      )}
    </div>
  );
}

/** The same answer for whoever runs one of a business's shops: only the business itself can open or close it. */
function KeeperState({ shop, open, business }: { shop: OwnShop; open: boolean; business: string }) {
  const [title, text, look] = !open || !shop.on
    ? ["Buyers can't see your shop at the moment", `${business} has to open it. Please ask them.`, "border-amber-200 bg-amber-50"]
    : shop.forSale === 0
      ? ["Your shop is open", "Add a piece, or show one that is hidden, and buyers can find you.", "border-green-200 bg-green-50"]
      : ["Buyers can see your shop", `${shop.forSale} ${shop.forSale === 1 ? "piece is" : "pieces are"} on the marketplace. It is one of the shops of ${business}.`, "border-green-200 bg-green-50"];
  return (
    <section aria-label="Can buyers see my shop?" className={`rounded-2xl border p-5 ${look}`}>
      <h2 className="font-semibold text-ink-900">{title}</h2>
      <p className="mt-1 text-sm leading-relaxed text-stone-700 [overflow-wrap:anywhere]">{text}</p>
      {open && shop.href && shop.forSale > 0 && (
        <a href={shop.href} target="_blank" rel="noreferrer" className="btn-secondary mt-3 min-h-[44px]">
          See it as buyers do
        </a>
      )}
    </section>
  );
}

/** One plain answer to "can buyers see my shop?", and what to do next. */
function ShopState({
  business,
  pieces,
  shown,
  link,
}: {
  business: { name: string; marketStatus: string; marketNote: string | null; storefrontEnabled: boolean; practiceFilledAt: Date | null; sellerDetailsAt: Date | null };
  pieces: number;
  shown: number;
  link: string | null;
}) {
  const [title, text, look] = business.practiceFilledAt
    ? ["This is a practice shop", "Its made-up pieces are never shown to buyers.", "border-amber-200 bg-amber-50"]
    : business.marketStatus === "HIDDEN"
      ? ["Buyers can't see your shop at the moment", business.marketNote || "Please write to us on the Help page, and we'll tell you what is missing.", "border-red-200 bg-red-50"]
      : business.marketStatus === "WAITING"
        ? pieces === 0
          ? [`Welcome, ${business.name}`, "Send your business details below and add your first piece. A person from our team looks at both. After our yes, buyers can see your shop.", "border-amber-200 bg-amber-50"]
          : business.sellerDetailsAt === null
            ? ["One thing is missing: your business details", "Send them below. We need them before buyers can see your shop.", "border-amber-200 bg-amber-50"]
            : ["We are looking at your shop", "Buyers can see it after we say yes. You'll get a notice here. You can keep adding pieces.", "border-amber-200 bg-amber-50"]
        : !business.storefrontEnabled
          ? ["Your shop is closed", "Buyers can't see it. Open it again under Shop details.", "border-stone-200 bg-stone-50"]
          : shown === 0
            ? ["Your shop is approved", "Add a piece, or show one you have hidden, and buyers can find you.", "border-green-200 bg-green-50"]
            : ["Buyers can see your shop", `${shown} ${shown === 1 ? "piece is" : "pieces are"} on the marketplace.`, "border-green-200 bg-green-50"];
  return (
    <section aria-label="Can buyers see my shop?" className={`rounded-2xl border p-5 ${look}`}>
      <h2 className="font-semibold text-ink-900">{title}</h2>
      <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-stone-700 [overflow-wrap:anywhere]">{text}</p>
      {link && (
        <a href={link} target="_blank" rel="noreferrer" className="btn-secondary mt-3 min-h-[44px]">
          See it as buyers do
        </a>
      )}
    </section>
  );
}

function PieceLine({ item, price, note }: { item: { name: string; images: string[]; gemstoneType: string | null; caratWeight: number | null; quantity: number; publicShowPrice: boolean; status: string }; price: Price | null; note: string | null }) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-stone-100 text-stone-400">
        {item.images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoAt(item.images[0], 200)} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <GemflowMark size={24} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">{item.name}</p>
        <p className="text-sm text-stone-600">{[item.gemstoneType, item.caratWeight ? `${item.caratWeight} ct` : null, item.quantity > 1 ? `${item.quantity} of them` : null].filter(Boolean).join(" · ")}</p>
        {item.status !== "SOLD" && <p className="text-sm font-medium text-ink-900">{price ? formatMoney(price.amount, price.currency) : PRICE_ON_REQUEST}</p>}
        {note && <p className="text-sm text-amber-800">{note}</p>}
      </div>
    </div>
  );
}

function Move({ id, what, label, name }: { id: string; what: "hide" | "show" | "sold" | "back"; label: string; name: string }) {
  return (
    <form action={movePiece.bind(null, id, what)}>
      <SubmitButton className="btn-secondary min-h-[44px]" pending="…">
        {label}
        <span className="sr-only">: {name}</span>
      </SubmitButton>
    </form>
  );
}
