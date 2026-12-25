import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CURRENCY_CODES, CURRENCY_NAMES } from "@/lib/currency";
import { getSession } from "@/lib/auth";
import { unscopedDb } from "@/lib/db";
import { publicTerms } from "@/lib/marketCheckout";
import { paidWhenPublic, sellerCost, type PublicTerms } from "@/lib/marketPayRules";
import { isMarketplaceHost, marketplaceCategories } from "@/lib/storefront";
import { FREE_SHOP_PIECES, onlyFreeShop } from "@/lib/tools";
import { suggestedCurrency } from "@/lib/viewerCurrency";
import { WHATSAPP_HELP } from "@/lib/whatsappNumber";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { PasswordBox } from "@/components/PasswordBox";
import { MarketShell } from "@/components/market/MarketShell";
import { FIELD, HEADING, LINER, PRIMARY, TITLE } from "@/components/market/look";
import { FORM_ERROR, HELP, LABEL, PROBLEM } from "@/components/market/form";
import { GEM_FIELDS } from "@/lib/gemField";
import { openShop } from "./actions";

export const metadata: Metadata = {
  title: "Open a free shop on GemLog Marketplace",
  description: "Sell gems and jewellery on the GemLog Marketplace. Free to open, no card needed.",
};

const steps = (terms: PublicTerms | null) => [
  ["Open your shop", "Fill in this form. No card needed."],
  ["Add your pieces", `Take photos with your phone, then write the price and what you know about the stone. Up to ${FREE_SHOP_PIECES} pieces at a time.`],
  ["We look at it", "A person checks every new shop. After that, buyers can see it."],
  terms ? ["Buyers order", `They pay on the marketplace. You pay only when you sell: ${sellerCost(terms)}. We send your money to your bank ${paidWhenPublic(terms)}.`] : ["Buyers write to you", "They message you on WhatsApp and pay you directly. We take no commission."],
];

const CHOICE = "flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-paper-line px-4 has-[:checked]:border-paper-ink has-[:checked]:bg-paper-pale";

/** Anyone can open a shop here, on the marketplace's own address only. */
export default async function OpenShopPage() {
  if (!(await isMarketplaceHost())) notFound();
  const [session, stocked, suggested, terms] = await Promise.all([getSession(), marketplaceCategories(), suggestedCurrency(), publicTerms()]);
  const mine = session ? await unscopedDb.business.findUnique({ where: { id: session.businessId }, select: { tools: true, name: true } }) : null;
  if (mine && onlyFreeShop(mine.tools)) redirect("/my-shop");

  return (
    <MarketShell stocked={stocked} gem={GEM_FIELDS.green} askSellers={false}>
      <div className="mx-auto grid max-w-7xl gap-x-14 gap-y-10 px-4 pt-8 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:pt-12">
        <div className="min-w-0">
          <h1 className={TITLE}>Open your shop, free</h1>
          <p className="mt-3 max-w-xl text-lg leading-relaxed text-paper-muted">For anyone who sells gems or jewellery, from one stone to a whole showcase. {terms ? "No card needed, and nothing to pay until you sell." : "No card and no commission."} We look at each new shop before buyers see it.</p>

          {mine ? (
            <div className="mt-8 max-w-xl rounded-3xl border border-paper-line p-6">
              <p className="text-lg font-bold">You are signed in as {mine.name}</p>
              <p className="mt-2 leading-relaxed">You already have a system with us, so you don&apos;t need a second one. Choose there which of your pieces buyers can see here.</p>
              <Link href="/dashboard" className={`${PRIMARY} mt-4`}>Go to {mine.name}</Link>
            </div>
          ) : (
            <FieldForm action={openShop} submit="Open my shop" pending="Opening your shop…" className="mt-8 max-w-xl space-y-6" buttonClassName={`${PRIMARY} w-full`} errorClassName={FORM_ERROR}>
              <div>
                <label className={LABEL} htmlFor="shopName">Name of your shop</label>
                <input id="shopName" name="shopName" required maxLength={60} autoComplete="organization" className={FIELD} aria-describedby="shopName-help shopName-problem" />
                <p id="shopName-help" className={HELP}>Buyers see this name.</p>
                <FieldError name="shopName" className={PROBLEM} />
              </div>
              <div>
                <label className={LABEL} htmlFor="ownerName">Your own name</label>
                <input id="ownerName" name="ownerName" required maxLength={80} autoComplete="name" className={FIELD} aria-describedby="ownerName-problem" />
                <FieldError name="ownerName" className={PROBLEM} />
              </div>
              <div>
                <label className={LABEL} htmlFor="whatsapp">WhatsApp number</label>
                <input id="whatsapp" name="whatsapp" type="tel" required maxLength={24} autoComplete="tel" placeholder="+" className={FIELD} aria-describedby="whatsapp-help whatsapp-problem" />
                <p id="whatsapp-help" className={HELP}>{WHATSAPP_HELP} Buyers message you here.</p>
                <FieldError name="whatsapp" className={PROBLEM} />
              </div>
              <div>
                <label className={LABEL} htmlFor="email">Email</label>
                <input id="email" name="email" type="email" required maxLength={200} autoComplete="email" className={FIELD} aria-describedby="email-help email-problem" />
                <p id="email-help" className={HELP}>You sign in with it. Buyers don&apos;t see it.</p>
                <FieldError name="email" className={PROBLEM} />
              </div>
              <div>
                <label className={LABEL} htmlFor="password">Password</label>
                <PasswordBox id="password" name="password" className={FIELD} describedBy="password-help password-problem" />
                <p id="password-help" className={HELP}>At least 10 characters.</p>
                <FieldError name="password" className={PROBLEM} />
              </div>
              <div>
                <label className={LABEL} htmlFor="currency">Your currency</label>
                <select id="currency" name="currency" required defaultValue={suggested ?? ""} className={FIELD} aria-describedby="currency-help currency-problem">
                  <option value="">Choose…</option>
                  {CURRENCY_CODES.map((c) => <option key={c} value={c}>{c}, {CURRENCY_NAMES[c]}</option>)}
                </select>
                <p id="currency-help" className={HELP}>You can still price a piece in dollars or another currency.</p>
                <FieldError name="currency" className={PROBLEM} />
              </div>
              <fieldset aria-describedby="licence-help licence-problem">
                <legend className={LABEL}>Do you have a gem dealer&apos;s licence?</legend>
                <div className="space-y-2">
                  <label className={CHOICE}><input type="radio" name="licence" value="YES" required className="h-5 w-5 accent-paper-blue" />Yes</label>
                  <label className={CHOICE}><input type="radio" name="licence" value="NO" className="h-5 w-5 accent-paper-blue" />No, or not yet</label>
                  <label className={CHOICE}><input type="radio" name="licence" value="NOT_NEEDED" className="h-5 w-5 accent-paper-blue" />Not needed where I sell</label>
                </div>
                <p id="licence-help" className={HELP}>In some countries, Sri Lanka for example, selling gems needs one. Only we see your answer.</p>
                <FieldError name="licence" className={PROBLEM} />
                <label className={`${LABEL} mt-4`} htmlFor="licenceNumber">Licence number, if you have one</label>
                <input id="licenceNumber" name="licenceNumber" maxLength={60} autoComplete="off" className={FIELD} />
              </fieldset>
              <div>
                <label className="flex cursor-pointer items-start gap-3 leading-relaxed">
                  <input type="checkbox" name="honest" required className="mt-1 h-5 w-5 shrink-0 accent-paper-blue" aria-describedby="honest-problem" />
                  <span>What I write about my pieces will be true, and I will say when a stone is treated.</span>
                </label>
                <FieldError name="honest" className={PROBLEM} />
              </div>
              <div className="hidden" aria-hidden="true">
                <label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label>
              </div>
            </FieldForm>
          )}
          {!mine && (
            <p className="mt-5 text-[15px]">
              Already have one? <Link href="/login" className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4 hover:no-underline">Sign in</Link>
            </p>
          )}
        </div>

        <aside className={`self-start overflow-hidden rounded-3xl p-6 sm:p-10 lg:sticky lg:top-6 ${LINER}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/market/gem/emerald.webp" alt="" width={1000} height={1000} className="-mt-4 mb-2 ml-auto w-[46%] drop-shadow-[0_24px_24px_rgba(0,0,0,.35)] sm:-mt-6 sm:w-[52%]" />
          <h2 className={HEADING}>How it works</h2>
          <ol className="mt-5">
            {steps(terms).map(([title, text]) => (
              <li key={title} className="border-t border-[color-mix(in_srgb,var(--gem-ink)_30%,transparent)] py-4 last:pb-0">
                <h3 className="font-caslon text-[1.7rem] leading-tight">{title}</h3>
                <p className="mt-1 text-[16px] leading-relaxed">{text}</p>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </MarketShell>
  );
}
