import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { PasswordBox } from "@/components/PasswordBox";
import { MarketShell } from "@/components/market/MarketShell";
import { FORM_ERROR, HELP, LABEL, PROBLEM } from "@/components/market/form";
import { FIELD, PRIMARY } from "@/components/market/look";
import { buyerForNewPassword } from "@/lib/buyer";
import { emailConfigured } from "@/lib/email";
import { gemLogUrl } from "@/lib/externalApp";
import { isMarketplaceHost, marketplaceCategories } from "@/lib/storefront";
import { askNewPassword, saveNewPassword } from "../actions";

// The link in the e-mail is a key: it must not travel on to another website.
export const metadata: Metadata = { title: "Choose a new password", robots: { index: false }, referrer: "no-referrer" };

export default async function NewPasswordPage({ searchParams }: { searchParams: Promise<{ key?: string; sent?: string }> }) {
  if (!(await isMarketplaceHost())) notFound();
  const { key, sent } = await searchParams;
  const [stocked, buyer] = await Promise.all([marketplaceCategories(), key ? buyerForNewPassword(key) : null]);
  const canMail = emailConfigured() && gemLogUrl() !== null;
  return (
    <MarketShell stocked={stocked}>
      <div className="mx-auto max-w-xl px-4 pt-6 sm:px-6 lg:pt-10">
        <h1 className="text-3xl font-bold leading-[1.05] tracking-tight sm:text-4xl">Choose a new password</h1>
        {key && buyer ? (
          <FieldForm action={saveNewPassword.bind(null, key)} submit="Save and sign in" pending="Saving…" className="mt-6 space-y-5" buttonClassName={`${PRIMARY} w-full`} errorClassName={FORM_ERROR}>
            <div>
              <label className={LABEL} htmlFor="password">New password for {buyer.email}</label>
              <PasswordBox id="password" name="password" className={FIELD} describedBy="password-help password-problem" />
              <p id="password-help" className={HELP}>At least 10 characters.</p>
              <FieldError name="password" className={PROBLEM} />
            </div>
          </FieldForm>
        ) : sent ? (
          <p role="status" className="mt-6 bg-paper-pale px-4 py-3 leading-relaxed">If there is an account with that email, a link is on its way. It works for one hour. Look in the spam folder too.</p>
        ) : canMail ? (
          <>
            {key && <p role="alert" className={`${FORM_ERROR} mt-6`}>This link has been used, or is older than an hour. Ask for a new one.</p>}
            <FieldForm action={askNewPassword} submit="Send me a link" pending="Sending…" className="mt-6 space-y-5" buttonClassName={`${PRIMARY} w-full`} errorClassName={FORM_ERROR}>
              <div>
                <label className={LABEL} htmlFor="email">The email you ordered with</label>
                <input id="email" name="email" type="email" required maxLength={200} autoComplete="email" className={FIELD} aria-describedby="email-problem" />
                <FieldError name="email" className={PROBLEM} />
              </div>
            </FieldForm>
          </>
        ) : (
          <div className="mt-6 border border-paper-ink p-5">
            <p className="leading-relaxed">Write to us, and a person from our team helps you back in. Tell us the email you ordered with and your order number, never a password.</p>
            <Link href="/help?product=gemlog-os" className={`${PRIMARY} mt-4`}>Write to us</Link>
          </div>
        )}
      </div>
    </MarketShell>
  );
}
