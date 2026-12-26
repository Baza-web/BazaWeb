import Link from "next/link";
import { ArrowLeft } from "@/components/icons";
import { requireSessionOrRedirect } from "@/lib/auth";
import { adviceFor, openingOrder, shopsWeHave } from "@/lib/collectionShops";
import { db } from "@/lib/db";
import { canRunShop } from "@/lib/myShop";
import { canManageBrands } from "@/lib/rbac";
import { ShelfProblem, listCollections } from "@/lib/shopifyShelf";
import { storeAddress } from "@/lib/shopifyStones";
import { CollectionList, type Row } from "./CollectionList";

export const metadata = { title: "A shop for every collection" };
export const maxDuration = 120;

const PAGE = "/inventory/marketplace/collections";

/** Every collection of a Shopify store as a shop on the marketplace, opened with one press. */
export default async function CollectionsPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session) || !canManageBrands(session.roles)) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const [{ store: typed }, shelves, branches, brands] = await Promise.all([
    searchParams,
    db.shopifyShelf.findMany({ select: { store: true, collection: true, brandId: true, brand: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    db.branch.findMany({ select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
    db.brand.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
  ]);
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
      rows = openingOrder(all, ours).map((c) => {
        const advice = adviceFor(c);
        const shelf = mine.get(c.handle);
        return { ...c, ...advice, brand: ours.get(c.handle) ?? null, shop: shelf ? (shelf.brand?.name ?? session.businessName) : null };
      });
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
        <h1 className="page-title">A shop for every collection</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-stone-600">
          Each collection of your Shopify shop becomes a shop on the marketplace. A piece can be in one shop only: the small collections are filled first, and the big ones get what is left. Tea and spices always stay out.
        </p>
      </div>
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
        <CollectionList store={address.store} rows={rows} branches={branches} branchId={branches.some((b) => b.id === session.branchId) ? session.branchId! : branches[0].id} />
      )}
    </div>
  );
}
