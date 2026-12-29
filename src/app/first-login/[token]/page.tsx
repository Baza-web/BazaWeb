import type { Metadata } from "next";
import Link from "next/link";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { PasswordBox } from "@/components/PasswordBox";
import { MarketShell } from "@/components/market/MarketShell";
import { ShopLogo } from "@/components/market/ShopLogo";
import { FORM_ERROR, HELP, LABEL, PROBLEM } from "@/components/market/form";
import { FIELD, PRIMARY, TITLE } from "@/components/market/look";
import { getSession } from "@/lib/auth";
import { readInvite } from "@/lib/shopInvites";
import { marketplaceCategories } from "@/lib/storefront";
import { firstLogin } from "./actions";

export const metadata: Metadata = { title: "Open your shop", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Where the link of a shop leads: the person chooses their own password, so nobody ever sends one. */
export default async function FirstLoginPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invite, stocked, session] = await Promise.all([readInvite(token), marketplaceCategories(), getSession()]);

  return (
    <MarketShell stocked={stocked}>
      <div className="mx-auto max-w-xl px-4 pt-8 sm:px-6 lg:pt-12">
        {!invite ? (
          <>
            <h1 className={TITLE}>This link doesn&apos;t work any more</h1>
            <p className="mt-3 text-lg leading-relaxed text-paper-muted">Each link opens a shop once, and only for some days. If you have made your login already, sign in with it. Otherwise ask for a new link.</p>
            <Link href="/login" className={`${PRIMARY} mt-6`}>Sign in</Link>
          </>
        ) : (
          <>
            {invite.logoUrl && <ShopLogo src={invite.logoUrl} size={72} fill />}
            <h1 className={`${TITLE} ${invite.logoUrl ? "mt-4" : ""} [overflow-wrap:anywhere]`}>{invite.shop}</h1>
            <p className="mt-3 text-lg leading-relaxed text-paper-muted">{invite.businessName} gives you this shop to run. Choose your own password, and start adding pieces.</p>
            {session && <p className="mt-4 rounded-2xl border border-paper-line p-4 leading-relaxed">You are signed in as {session.name} on this device. If you go on, you are signed out there. To give this link to somebody else, just send it to them.</p>}
            <FieldForm action={firstLogin.bind(null, token)} submit="Open my shop" pending="Opening your shop…" className="mt-8 space-y-6" buttonClassName={`${PRIMARY} w-full`} errorClassName={FORM_ERROR}>
              <div>
                <label className={LABEL} htmlFor="name">Your name</label>
                <input id="name" name="name" required maxLength={80} autoComplete="name" className={FIELD} aria-describedby="name-problem" />
                <FieldError name="name" className={PROBLEM} />
              </div>
              <div>
                <label className={LABEL} htmlFor="email">Email</label>
                <input id="email" name="email" type="email" required maxLength={200} autoComplete="email" className={FIELD} aria-describedby="email-help email-problem" />
                <p id="email-help" className={HELP}>You sign in with it. Buyers don&apos;t see it.</p>
                <FieldError name="email" className={PROBLEM} />
              </div>
              <div>
                <label className={LABEL} htmlFor="password">Choose a password</label>
                <PasswordBox id="password" name="password" className={FIELD} describedBy="password-help password-problem" />
                <p id="password-help" className={HELP}>At least 10 characters. Only you know it, and you can change it any time.</p>
                <FieldError name="password" className={PROBLEM} />
              </div>
              <div className="hidden" aria-hidden="true">
                <label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label>
              </div>
            </FieldForm>
          </>
        )}
      </div>
    </MarketShell>
  );
}
