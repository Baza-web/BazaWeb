import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FieldForm } from "@/components/FieldForm";
import { MarketShell } from "@/components/market/MarketShell";
import { FORM_ERROR, LABEL } from "@/components/market/form";
import { FIELD, PRIMARY, SECONDARY } from "@/components/market/look";
import { getBuyer, safeNext } from "@/lib/buyer";
import { isMarketplaceHost, marketplaceCategories } from "@/lib/storefront";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "Sign in to your orders" };

export default async function BuyerSignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!(await isMarketplaceHost())) notFound();
  const next = safeNext((await searchParams).next);
  if (await getBuyer()) redirect(next);
  const stocked = await marketplaceCategories();
  return (
    <MarketShell stocked={stocked}>
      <div className="mx-auto grid max-w-5xl gap-10 px-4 pt-6 sm:px-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:pt-10">
        <div>
          <h1 className="text-3xl font-bold leading-[1.05] tracking-tight sm:text-5xl">Sign in to your orders</h1>
          <p className="mt-3 text-[17px] leading-relaxed text-paper-muted">You don&apos;t need an account to look around. You make one when you order your first piece.</p>
          <FieldForm action={signIn.bind(null, next)} submit="Sign in" pending="Signing in…" className="mt-6 space-y-5" buttonClassName={`${PRIMARY} w-full`} errorClassName={FORM_ERROR}>
            <div>
              <label className={LABEL} htmlFor="email">Email</label>
              <input id="email" name="email" type="email" required maxLength={200} autoComplete="email" className={FIELD} />
            </div>
            <div>
              <label className={LABEL} htmlFor="password">Password</label>
              <input id="password" name="password" type="password" required maxLength={200} autoComplete="current-password" className={FIELD} />
            </div>
          </FieldForm>
          <p className="mt-3">
            <Link href="/my-orders/password" className="inline-flex min-h-[44px] items-center text-[15px] underline underline-offset-4 hover:no-underline">I forgot my password</Link>
          </p>
        </div>
        <aside className="self-start border border-paper-ink p-5">
          <h2 className="text-xl font-bold">Do you have a shop here?</h2>
          <p className="mt-2 leading-relaxed">Shops and traders have their own sign-in.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/login" className={SECONDARY}>Sign in to my shop</Link>
            <Link href="/open-shop" className={SECONDARY}>Open a free shop</Link>
          </div>
        </aside>
      </div>
    </MarketShell>
  );
}
