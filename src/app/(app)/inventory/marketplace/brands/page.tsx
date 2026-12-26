import Link from "next/link";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { ArrowLeft } from "@/components/icons";
import { ShopLogo } from "@/components/market/ShopLogo";
import { requireSessionOrRedirect } from "@/lib/auth";
import { ownShops } from "@/lib/brandShopAdmin";
import { canRunShop } from "@/lib/myShop";
import { canManageBrands } from "@/lib/rbac";
import { addBrandShop } from "./actions";

export const metadata = { title: "Brand shops" };

const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;

/** Every shop this business has on the marketplace, and the brands that could have one. */
export default async function BrandShopsPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session)) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const [shops, { message }] = await Promise.all([ownShops(session.businessId), searchParams]);
  const open = shops.filter((s) => s.on);
  const closed = shops.filter((s) => !s.on);

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/inventory/marketplace" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          <ArrowLeft size={14} aria-hidden="true" />
          Marketplace
        </Link>
        <h1 className="page-title">Brand shops</h1>
        <p className="mt-1 text-sm leading-relaxed text-stone-600">Each brand can have its own shop on the marketplace, with its own name, logo and pieces. Everything else stays in your main shop.</p>
      </div>
      {canManageBrands(session.roles) && (
        <div className="flex flex-wrap gap-3">
          <Link href="/inventory/marketplace/logins" className="btn-secondary min-h-[44px]">Shop logins</Link>
          <Link href="/inventory/marketplace/collections" className="btn-secondary min-h-[44px]">A shop for every Shopify collection</Link>
        </div>
      )}
      {message && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{message.slice(0, 300)}</p>}

      <section aria-labelledby="open">
        <h2 id="open" className="section-title mb-3">Open shops</h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {open.map((s) => (
            <li key={s.id}>
              <Link href={`/inventory/marketplace/brands/${s.id}`} className="card flex h-full items-center gap-4 hover:border-stone-400">
                <ShopLogo src={s.logoUrl} size={64} fill={s.id !== "main"} />
                <span className="min-w-0 text-sm text-stone-600">
                  <span className="block text-base font-semibold text-ink-900 [overflow-wrap:anywhere]">{s.name}</span>
                  {s.id === "main" && <span className="block">Your main shop</span>}
                  <span className="block">{s.forSale > 0 ? `${pieces(s.forSale)} for sale` : "Nothing for sale, so buyers don't see it in the list"}</span>
                  {s.waiting > 0 && <span className="block font-medium text-amber-800">{s.waiting} {s.waiting === 1 ? "order waits" : "orders wait"} for you</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {closed.length > 0 && (
        <section aria-labelledby="closed">
          <h2 id="closed" className="section-title mb-3">Brands without a shop</h2>
          <ul className="card divide-y divide-stone-100 !p-0">
            {closed.map((s) => (
              <li key={s.id}>
                <Link href={`/inventory/marketplace/brands/${s.id}`} className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3 text-sm hover:bg-stone-50">
                  <span className="font-medium text-ink-900 [overflow-wrap:anywhere]">{s.name}</span>
                  <span className="shrink-0 font-medium text-brand-700">Open a shop</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card" aria-labelledby="add">
        <h2 id="add" className="section-title mb-3">Add a shop</h2>
        <FieldForm action={addBrandShop} submit="Add this shop" pending="Adding…" className="space-y-4" buttonClassName="btn-primary min-h-[48px] w-full px-6 sm:w-auto">
          <div>
            <label className="label" htmlFor="name">Name of the shop</label>
            <input id="name" name="name" required maxLength={60} autoComplete="off" className="input min-h-[44px] max-w-sm" aria-describedby="name-help name-problem" />
            <p id="name-help" className="mt-1 text-sm text-stone-600">It becomes one of your brands too.</p>
            <FieldError name="name" />
          </div>
        </FieldForm>
      </section>
    </div>
  );
}
