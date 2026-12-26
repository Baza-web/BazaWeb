import type { ReactNode } from "react";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { ArrowLeft } from "@/components/icons";
import { requireSessionOrRedirect, type ActiveSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canRunShop } from "@/lib/myShop";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { photoAt, proofTag, storeAddress } from "@/lib/shopifyStones";
import { EVERY_MINUTES, ShelfProblem, listCollections, lookFirst, readCollection, type Collection } from "@/lib/shopifyShelf";
import { formatDate, formatMoney } from "@/lib/utils";
import { checkNow, connectShelf, letThemGo, pauseShelf, stopShelf } from "./actions";

export const metadata = { title: "Shopify on the marketplace" };
export const maxDuration = 120;

const PAGE = "/inventory/marketplace/shopify";
const ERROR = "rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800";
const LIST = 30;

type Search = { shelf?: string; new?: string; brand?: string; store?: string; collection?: string; branch?: string; error?: string; message?: string };

export default async function ShopifyShelfPage({ searchParams }: { searchParams: Promise<Search> }) {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session)) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const search = await searchParams;
  const [shelves, business] = await Promise.all([
    db.shopifyShelf.findMany({ include: { brand: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { slug: true, storefrontEnabled: true, marketStatus: true, practiceFilledAt: true } }),
  ]);

  const adding = shelves.length === 0 || search.new === "1" || Boolean(search.store);
  // With one collection there is nothing to choose from.
  const shelf = adding ? undefined : (shelves.find((s) => s.id === search.shelf) ?? (shelves.length === 1 ? shelves[0] : undefined));

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <Link href="/inventory/marketplace" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          <ArrowLeft size={14} aria-hidden="true" />
          Marketplace
        </Link>
        <h1 className="page-title">Shopify on the marketplace</h1>
        <p className="mt-1 text-sm leading-relaxed text-stone-600">Show a collection from your Shopify shop on the marketplace. What you change in Shopify changes here by itself, about every {EVERY_MINUTES} minutes.</p>
      </div>
      {search.error && <p role="alert" className={ERROR}>{search.error.slice(0, 300)}</p>}
      {search.message && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{search.message.slice(0, 300)}</p>}
      {business.practiceFilledAt ? (
        <Notice>This is a practice account: its pieces are never shown to the public.</Notice>
      ) : !business.storefrontEnabled ? (
        <Notice>
          Your shop is closed, so buyers can&apos;t see your pieces yet. An Owner can open it on the <Link href="/inventory/marketplace" className="font-medium underline underline-offset-4">Marketplace page</Link>.
        </Notice>
      ) : (
        business.marketStatus !== "APPROVED" && <Notice>Your shop is not open to buyers on the marketplace at the moment.</Notice>
      )}
      {adding ? (
        <>
          <Connect session={session} slug={business.slug} search={search} />
          {shelves.length > 0 && <Link href={PAGE} className="btn-secondary min-h-[44px]">Back to {shelves.length === 1 ? "my collection" : `my ${shelves.length} collections`}</Link>}
        </>
      ) : (
        <>
          {shelf ? <Connected shelf={shelf} /> : <Shelves shelves={shelves} />}
          <div className="flex flex-wrap gap-3">
            {shelf && shelves.length > 1 && <Link href={PAGE} className="btn-secondary min-h-[44px]">All {shelves.length} collections</Link>}
            <Link href={`${PAGE}?new=1`} className="btn-secondary min-h-[44px]">Bring in another collection</Link>
          </div>
        </>
      )}
    </div>
  );
}

/** Several collections: how each one is doing, and the way into it. */
async function Shelves({ shelves }: { shelves: Shelf[] }) {
  const counts = await Promise.all(shelves.map((s) => db.inventoryItem.count({ where: onMarket(s.id) })));
  return (
    <section className="card" aria-label="Collections">
      <ul className="divide-y divide-stone-100">
        {shelves.map((s, i) => {
          const state = stateOf(s);
          return (
            <li key={s.id}>
              <Link href={`${PAGE}?shelf=${s.id}`} className="flex min-h-[56px] flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm hover:underline">
                <span className="min-w-0">
                  <span className="block font-medium text-ink-900 [overflow-wrap:anywhere]">{s.collectionTitle}</span>
                  <span className="block text-stone-600 [overflow-wrap:anywhere]">{s.brand ? s.brand.name : "No brand"} · {counts[i]} on the marketplace</span>
                </span>
                <span className={`badge whitespace-nowrap ${state.tone}`}>{state.word}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const onMarket = (shelfId: string) => ({ visibility: "PUBLIC" as const, status: "IN_STOCK" as const, quantity: { gt: 0 }, marketBlockedNote: null, shopifyStone: { is: { shelfId } } });
const stateOf = (shelf: Shelf) => (!shelf.active ? { word: "Paused", tone: "bg-stone-100 text-stone-700" } : shelf.heldCount || shelf.problem ? { word: "Needs a look", tone: "bg-amber-100 text-amber-900" } : { word: "Working", tone: "bg-green-100 text-green-800" });

const Notice = ({ children }: { children: ReactNode }) => <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{children}</p>;

// ---------------------------------------------------------------------------
// Connecting: address, collection, a look at what comes in
// ---------------------------------------------------------------------------

async function Connect({ session, slug, search }: { session: ActiveSession; slug: string; search: Search }) {
  const typed = (search.store ?? "").slice(0, 300);
  if (!typed) return <AddressStep brand={search.brand} />;
  const address = storeAddress(typed);
  if (!address) return <AddressStep brand={search.brand} typed={typed} problem="Write the address of the shop, for example www.yourshop.com" />;
  const collection = (search.collection ?? address.collection ?? "").slice(0, 200);
  const branches = await db.branch.findMany({ select: { id: true, name: true }, orderBy: { createdAt: "asc" } });
  try {
    if (!collection) return <CollectionStep store={address.store} collections={await listCollections(address.store)} branches={branches} brand={search.brand} />;
    const branch = branches.find((b) => b.id === search.branch) ?? branches.find((b) => b.id === session.branchId) ?? branches[0];
    if (!branch) return <p className={ERROR}>Add a branch first: every piece is kept at one.</p>;
    return await LookStep({ session, slug, store: address.store, collection, branch, several: branches.length > 1, brand: search.brand });
  } catch (err) {
    if (err instanceof ShelfProblem) return <AddressStep brand={search.brand} typed={typed} problem={err.message} />;
    throw err;
  }
}

function AddressStep({ brand, typed, problem }: { brand?: string; typed?: string; problem?: string }) {
  return (
    <form action={PAGE} className="card space-y-4">
      {brand && <input type="hidden" name="brand" value={brand} />}
      <div>
        <label className="label" htmlFor="store">Address of your Shopify shop</label>
        <input id="store" name="store" required maxLength={300} defaultValue={typed} placeholder="www.yourshop.com" autoComplete="off" autoCapitalize="none" spellCheck={false} inputMode="url" className="input min-h-[44px]" aria-describedby="store-help store-problem" aria-invalid={problem ? true : undefined} />
        <p id="store-help" className="mt-1 text-sm text-stone-600">Or paste the link of one collection. We only read what buyers can see, so no password or key is needed.</p>
        {problem && <p id="store-problem" role="alert" className="mt-1 text-sm font-medium text-red-700">{problem}</p>}
      </div>
      <button type="submit" className="btn-primary min-h-[48px] w-full px-6 sm:w-auto">Find my collections</button>
    </form>
  );
}

function CollectionStep({ store, collections, branches, brand }: { brand?: string; store: string; collections: Collection[]; branches: { id: string; name: string }[] }) {
  if (collections.length === 0) return <AddressStep typed={store} problem="This shop has no collections that buyers can see." />;
  const likely = collections.find((c) => /^gem ?stones?$/i.test(c.title)) ?? collections.find((c) => /gem/i.test(c.title));
  return (
    <form action={PAGE} className="card space-y-4">
      <input type="hidden" name="store" value={store} />
      {brand && <input type="hidden" name="brand" value={brand} />}
      <div>
        <label className="label" htmlFor="collection">Which collection from {store}?</label>
        <select id="collection" name="collection" required defaultValue={likely?.handle} className="input min-h-[44px]">
          {collections.map((c) => <option key={c.handle} value={c.handle}>{c.title}</option>)}
        </select>
      </div>
      {branches.length > 1 && (
        <div>
          <label className="label" htmlFor="branch">Where are these pieces kept?</label>
          <select id="branch" name="branch" className="input min-h-[44px]">
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-primary min-h-[48px] w-full px-6 sm:w-auto">Show me what comes in</button>
        <Link href={`${PAGE}?new=1`} className="btn-secondary min-h-[44px]">Another shop</Link>
      </div>
      <p className="text-sm text-stone-600">Nothing changes yet.</p>
    </form>
  );
}

async function LookStep({ session, slug, store, collection, branch, several, brand }: { brand?: string; session: ActiveSession; slug: string; store: string; collection: string; branch: { id: string; name: string }; several: boolean }) {
  const found = await readCollection(store, collection);
  const [{ plan, soldOut, doubts, elsewhere }, trusted, brands] = await Promise.all([
    lookFirst(session.businessId, found),
    isPlatformSuperadmin(session),
    db.brand.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const coming = [...plan.add, ...plan.join.map((j) => j.piece)];
  const pictures = coming.filter((p) => p.images[0]).slice(0, 8);
  const tag = proofTag(slug);
  return (
    <div className="space-y-5">
      <section className="card space-y-4" aria-labelledby="look">
        <div>
          <h2 id="look" className="section-title">{found.title}</h2>
          <p className="text-sm text-stone-600 [overflow-wrap:anywhere]">{store}{several && <> · kept at {branch.name}</>}</p>
        </div>
        <ul className="space-y-2 text-sm text-stone-700">
          <li><strong className="text-lg font-semibold text-ink-900">{coming.length}</strong> {coming.length === 1 ? "piece goes" : "pieces go"} on the marketplace</li>
          {plan.join.length > 0 && <li><strong className="font-semibold text-ink-900">{plan.join.length}</strong> of them {plan.join.length === 1 ? "is" : "are"} in your stock already with the same code. They are joined, not added twice; their name, photos and price then come from Shopify. What you paid stays.</li>}
          {soldOut > 0 && <li><strong className="font-semibold text-ink-900">{soldOut}</strong> {soldOut === 1 ? "is" : "are"} sold out in Shopify and {soldOut === 1 ? "stays" : "stay"} off</li>}
          {elsewhere.count > 0 && <li><strong className="font-semibold text-ink-900">{elsewhere.count}</strong> {elsewhere.count === 1 ? "is" : "are"} shown already through {elsewhere.titles.join(" and ")}, and {elsewhere.count === 1 ? "stays" : "stay"} there unless you move {elsewhere.count === 1 ? "it" : "them"} below</li>}
        </ul>
        {pictures.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {pictures.map((p) => (
              <li key={p.variantId} className="text-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoAt(p.images[0], 300)} alt="" loading="lazy" className="aspect-square w-full rounded-lg bg-stone-100 object-cover" />
                <span className="mt-1 line-clamp-2 block text-ink-900 [overflow-wrap:anywhere]">{p.name}</span>
                <span className="block text-stone-600">{formatMoney(p.price, found.currency)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {doubts.length > 0 && <Doubts store={store} rows={doubts.map((p) => ({ key: p.variantId, name: p.name, sku: p.sku, handle: p.handle, doubts: p.doubts }))} />}
      <section className="card space-y-4" aria-label="Start">
        {!trusted && (
          <div className="rounded-lg bg-stone-50 px-4 py-3 text-sm leading-relaxed text-stone-700">
            <p className="font-medium text-ink-900">First show that the shop is yours</p>
            <p className="mt-1">In Shopify, open any one product of this collection, add the tag <strong className="select-all font-semibold text-ink-900 [overflow-wrap:anywhere]">{tag}</strong> and save. You can take it off again afterwards.</p>
          </div>
        )}
        <p className="text-sm leading-relaxed text-stone-700">From then on Shopify leads: a new name, price, photo or description there is copied here, and a stone sold there leaves the marketplace. Nothing is ever changed in Shopify.</p>
        {coming.length > 0 || elsewhere.count > 0 ? (
          <FieldForm action={connectShelf.bind(null, store, collection, branch.id)} submit={coming.length > 0 ? `Put ${coming.length} on the marketplace` : "Connect this collection"} pending="Bringing them in, about a minute…" buttonClassName="btn-primary min-h-[48px] w-full px-6 text-base sm:w-auto" errorClassName={ERROR}>
            {brands.length > 0 && (
              <div className="mb-4">
                <label className="label" htmlFor="brandId">Which brand are these pieces?</label>
                <select id="brandId" name="brandId" defaultValue={brands.some((b) => b.id === brand) ? brand : ""} className="input min-h-[44px]" aria-describedby="brandId-problem">
                  <option value="">No brand</option>
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <p className="mt-1 text-sm text-stone-600">A brand gets its own shop on the marketplace. With no brand they go to your main shop.</p>
                <FieldError name="brandId" />
              </div>
            )}
            {elsewhere.count > 0 && (
              <label className="mb-4 flex min-h-[44px] items-center gap-3 text-sm text-ink-900">
                <input type="checkbox" name="move" className="h-5 w-5 shrink-0" />
                Move the {elsewhere.count} from {elsewhere.titles.join(" and ")} to this collection
              </label>
            )}
          </FieldForm>
        ) : (
          <p className="text-sm font-medium text-amber-800">Nothing in this collection is for sale at the moment.</p>
        )}
        <Link href={`${PAGE}?store=${encodeURIComponent(store)}`} className="btn-secondary min-h-[44px]">Choose another collection</Link>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Connected
// ---------------------------------------------------------------------------

const ago = (date: Date) => {
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} hour${hours === 1 ? "" : "s"} ago` : `on ${formatDate(date)}`;
};

type Shelf = Prisma.ShopifyShelfGetPayload<{ include: { brand: { select: { name: true } } } }>;

async function Connected({ shelf }: { shelf: Shelf }) {
  const stone = { shelfId: shelf.id };
  const piece = { select: { id: true, name: true, sku: true } } as const;
  const soldThere = { ...stone, offAt: { not: null }, offWhy: "SOLD", item: { status: { notIn: ["SOLD" as const] } } };
  const soldHere = { ...stone, offAt: null, missedAt: null, item: { status: "SOLD" as const } };
  const doubtful = { ...stone, doubts: { isEmpty: false }, offAt: null, item: { status: { not: "SOLD" as const } } };
  const [shown, there, thereCount, here, hereCount, doubts] = await Promise.all([
    db.inventoryItem.count({ where: onMarket(shelf.id) }),
    db.shopifyStone.findMany({ where: soldThere, include: { item: piece }, orderBy: { offAt: "desc" }, take: LIST }),
    db.shopifyStone.count({ where: soldThere }),
    db.shopifyStone.findMany({ where: soldHere, include: { item: piece }, take: LIST }),
    db.shopifyStone.count({ where: soldHere }),
    db.shopifyStone.findMany({ where: doubtful, include: { item: piece }, take: LIST }),
  ]);
  const state = stateOf(shelf);
  const product = (handle: string) => `https://${shelf.store}/products/${encodeURIComponent(handle)}`;

  return (
    <>
      <section className="card space-y-4" aria-labelledby="shelf">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="shelf" className="section-title [overflow-wrap:anywhere]">{shelf.collectionTitle}</h2>
            <a href={`https://${shelf.store}/collections/${encodeURIComponent(shelf.collection)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center text-sm text-brand-700 underline underline-offset-4 hover:no-underline [overflow-wrap:anywhere]">{shelf.store}</a>
          </div>
          <span className={`badge whitespace-nowrap ${state.tone}`}>{state.word}</span>
        </div>
        <p className="text-sm text-stone-700">
          <strong className="text-lg font-semibold text-ink-900">{shown}</strong> on the marketplace{shelf.brand && <> as {shelf.brand.name}</>}.{" "}
          {shelf.updatedAt ? <>Up to date with Shopify {ago(shelf.updatedAt)}.</> : "Not read yet."}
        </p>
        {shelf.problem && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{shelf.problem}{shelf.checkedAt && <> Last tried {ago(shelf.checkedAt)}.</>}</p>}
        {shelf.heldCount !== null && (
          <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
            <p className="text-sm leading-relaxed text-amber-950"><strong className="font-semibold">{shelf.heldCount} pieces are gone from this collection at once.</strong> That can be a slip in Shopify, so they are still on the marketplace. Look at the collection there first.</p>
            <form action={letThemGo.bind(null, shelf.id)}><button type="submit" className="btn-secondary min-h-[44px]">That&apos;s right, take them off</button></form>
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          {shelf.active && <form action={checkNow.bind(null, shelf.id)}><button type="submit" className="btn-primary min-h-[44px]">Check now</button></form>}
          <form action={pauseShelf.bind(null, shelf.id, !shelf.active)}><button type="submit" className={`${shelf.active ? "btn-secondary" : "btn-primary"} min-h-[44px]`}>{shelf.active ? "Pause" : "Follow Shopify again"}</button></form>
        </div>
      </section>

      {there.length > 0 && (
        <Pieces title={`Sold out in Shopify (${thereCount})`} text="These left the marketplace by themselves. If a stone is sold, write the sale down here too, so that your stock and accounts are right." more={thereCount - there.length}>
          {there.map((s) => <Row key={s.id} href={`/inventory/${s.item!.id}`} name={s.item!.name} sku={s.item!.sku} />)}
        </Pieces>
      )}
      {here.length > 0 && (
        <Pieces title={`Sold here, still for sale in Shopify (${hereCount})`} text="Mark these as sold in Shopify, before somebody buys one there." more={hereCount - here.length}>
          {here.map((s) => <Row key={s.id} href={product(s.handle)} name={s.item!.name} sku={s.item!.sku} outside />)}
        </Pieces>
      )}
      {doubts.length > 0 && <Doubts store={shelf.store} rows={doubts.map((s) => ({ key: s.id, name: s.item!.name, sku: s.item!.sku, handle: s.handle, doubts: s.doubts }))} />}

      <details className="card">
        <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-ink-900">Disconnect Shopify</summary>
        <p className="mb-3 text-sm leading-relaxed text-stone-700">The {shown} pieces leave the marketplace. They stay in your stock, where only your shop sees them. Pieces that were in stock before get back the name, photos and price they had. Nothing changes in Shopify.</p>
        <form action={stopShelf.bind(null, shelf.id)}><button type="submit" className="btn-danger min-h-[44px]">Disconnect</button></form>
      </details>
    </>
  );
}

function Pieces({ title, text, more, children }: { title: string; text: string; more: number; children: ReactNode }) {
  return (
    <section className="card" aria-label={title}>
      <h2 className="section-title">{title}</h2>
      <p className="mt-1 text-sm leading-relaxed text-stone-600">{text}</p>
      <ul className="mt-3 divide-y divide-stone-100">{children}</ul>
      {more > 0 && <p className="mt-2 text-sm text-stone-600">And {more} more.</p>}
    </section>
  );
}

function Row({ href, name, sku, outside, note }: { href: string; name: string; sku: string; outside?: boolean; note?: string }) {
  return (
    <li>
      <a href={href} {...(outside ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="flex min-h-[44px] flex-col justify-center py-2 text-sm hover:underline">
        <span className="font-medium text-ink-900 [overflow-wrap:anywhere]">{name} <span className="font-normal text-stone-600">· {sku}</span></span>
        {note && <span className="text-amber-800">{note}</span>}
        {outside && <span className="sr-only">(opens in Shopify)</span>}
      </a>
    </li>
  );
}

function Doubts({ store, rows }: { store: string; rows: { key: string; name: string; sku: string; handle: string; doubts: string[] }[] }) {
  return (
    <Pieces title={`Please check in Shopify (${rows.length})`} text="Shopify says two different things about these. Buyers see “Not stated” until you put it right there." more={0}>
      {rows.map((r) => <Row key={r.key} href={`https://${store}/products/${encodeURIComponent(r.handle)}`} name={r.name} sku={r.sku} note={r.doubts.join(". ")} outside />)}
    </Pieces>
  );
}
