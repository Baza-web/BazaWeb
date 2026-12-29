import Link from "next/link";
import { ArrowLeft } from "@/components/icons";
import { requireSessionOrRedirect } from "@/lib/auth";
import { OWN_SHOP, adviceFor, brandFor, brandOrder, openingOrder, shopsWeHave } from "@/lib/collectionShops";
import { db } from "@/lib/db";
import { canRunShop } from "@/lib/myShop";
import { canManageBrands } from "@/lib/rbac";
import { ShelfProblem, listCollections } from "@/lib/shopifyShelf";
import { storeAddress } from "@/lib/shopifyStones";
import { OpenToBuyers } from "../OpenToBuyers";
import { CollectionList, type Row } from "./CollectionList";

export const metadata = { title: "Your Shopify collections" };
export const maxDuration = 120;

const PAGE = "/inventory/marketplace/collections";

/** The collections of a Shopify store into the business's shops on the marketplace, with one press. */
export default async function CollectionsPage({ searchParams }: { searchParams: Promise<{ store?: string; error?: string; message?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session) || !canManageBrands(session.roles)) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const [{ store: typed, error, message }, shelves, branches, allBrands] = await Promise.all([
    searchParams,
    db.shopifyShelf.findMany({ select: { store: true, collection: true, brandId: true, brand: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    db.branch.findMany({ select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
    db.brand.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
  ]);
  // A brand with the business's own name has no shop beside the main one (openBrandShop).
  const brands = allBrands.filter((b) => b.name.trim().toLowerCase() !== session.businessName.trim().toLowerCase());
  const wanted = (typed ?? shelves[0]?.store ?? "").slice(0, 300);
  const address = wanted ? storeAddress(wanted) : null;
  let problem = typed && !address ? "Write the address of the shop, for example www.yourshop.com" : null;
  let rows: Row[] | null = null;

  if (address && branches.length > 0) {
    try {
      const all = await listCollections(address.store);
      const mine = new Map(shelves.filter((s) => s.store === address.store).map((s) => [s.collection, s]));
      // A brand that follows a collection already doesn't get a second one by itself.
      const ours = shopsWeHave(all.filter((c) => !mine.has(c.handle)), brands.filter((b) => !shelves.some((s) => s.brandId === b.id)));
      const list = openingOrder(all, ours).map((c) => {
        const advice = adviceFor(c);
        const shelf = mine.get(c.handle);
        return { ...c, ...advice, byBrand: brandFor(c, brands), byCollection: ours.get(c.handle)?.id ?? OWN_SHOP, shop: shelf ? (shelf.brand?.name ?? session.businessName) : null };
      });
      // What will be brought in stands first, shop by shop; the lists we'd leave out are at the end.
      rows = brands.length > 0 ? [...brandOrder(list.filter((r) => r.tick), (r) => r.byBrand), ...list.filter((r) => !r.tick)] : list;
      if (rows.length === 0) problem = "This shop has no collections that buyers can see.";
    } catch (err) {
      if (!(err instanceof ShelfProblem)) throw err;
      problem = err.message;
    }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <Link href="/inventory/marketplace" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          <ArrowLeft size={14} aria-hidden="true" />
          Marketplace
        </Link>
        <h1 className="page-title">Your Shopify collections</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-stone-600">
          Bring the collections of your Shopify shop into your shops on the marketplace. Each one goes into the brand you choose, and a piece is only ever in one shop. Tea and spices always stay out.
        </p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error.slice(0, 300)}</p>}
      {message && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{message.slice(0, 300)}</p>}
      <OpenToBuyers back="collections" />
      {branches.length === 0 && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">Add a branch first: every piece is kept at one.</p>}
      {(!rows || rows.length === 0) && (
        <form action={PAGE} className="card space-y-4">
          <div>
            <label className="label" htmlFor="store">Address of your Shopify shop</label>
            <input id="store" name="store" required maxLength={300} defaultValue={wanted} placeholder="www.yourshop.com" autoComplete="off" autoCapitalize="none" spellCheck={false} inputMode="url" className="input min-h-[44px]" aria-describedby="store-help store-problem" aria-invalid={problem ? true : undefined} />
            <p id="store-help" className="mt-1 text-sm text-stone-600">We only read what buyers can see, so no password or key is needed.</p>
            {problem && <p id="store-problem" role="alert" className="mt-1 text-sm font-medium text-red-700">{problem}</p>}
          </div>
          <button type="submit" className="btn-primary min-h-[48px] w-full px-6 sm:w-auto">Show my collections</button>
        </form>
      )}
      {rows && rows.length > 0 && address && (
        <CollectionList store={address.store} rows={rows} brands={brands} mainShop={session.businessName} branches={branches} branchId={branches.some((b) => b.id === session.branchId) ? session.branchId! : branches[0].id} />
      )}
    </div>
  );
}
