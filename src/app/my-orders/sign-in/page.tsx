import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FieldForm } from "@/components/FieldForm";
import { MarketShell } from "@/components/market/MarketShell";
import { SignInAs } from "@/components/market/SignInAs";
import { FORM_ERROR, LABEL } from "@/components/market/form";
import { FIELD, PRIMARY, TITLE } from "@/components/market/look";
import { getBuyer, safeNext } from "@/lib/buyer";
import { isMarketplaceHost, marketplaceCategories } from "@/lib/storefront";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function BuyerSignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!(await isMarketplaceHost())) notFound();
  const next = safeNext((await searchParams).next);
  if (await getBuyer()) redirect(next);
  const stocked = await marketplaceCategories();
  return (
    <MarketShell stocked={stocked}>
      <div className="mx-auto max-w-md px-4 pt-8 sm:px-6 lg:pt-12">
          <h1 className={`${TITLE} mb-6`}>Sign in</h1>
          <SignInAs as="BUYER" />
          <p className="mt-6 text-[17px] leading-relaxed text-paper-muted">See your orders. You don&apos;t need an account to look around: you make one when you order your first piece.</p>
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
    </MarketShell>
  );
}
