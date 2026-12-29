import Link from "next/link";
import { Check } from "@phosphor-icons/react/dist/ssr";
import { planPayWords } from "@/lib/marketCheckout";
import { PLAN_DETAILS, TRIAL_DAYS, stripeConfigured, type PaidPlan } from "@/lib/stripe";
import { BAND_TEXT, GemBand, PublicFrame } from "@/components/market/PublicFrame";
import { HEADING, PRIMARY, SECONDARY } from "@/components/market/look";

export const metadata = { title: "GemLog OS pricing" };

/** What each plan adds to the one before it. */
const ADDS: Record<PaidPlan, string[]> = {
  STARTER: ["Inventory, Sales, Customers", "Accounting & Staff/HR"],
  BASIC: ["Reports, Purchasing, Repairs & Custom Orders"],
  PRO: ["Creative Hub and Voice Studio", "QR Management and Travel", "Orders Handling and WhatsApp"],
};
const FOR: Record<PaidPlan, { who: string; before?: string; stone: string }> = {
  STARTER: { who: "One shop, one or two people", stone: "w-14" },
  BASIC: { who: "Two or three shops and a team", before: "Starter", stone: "w-[84px]" },
  PRO: { who: "As many shops and people as you have", before: "Growth", stone: "w-[116px]" },
};

const SUPPORT_LABEL: Record<PaidPlan, string> = {
  STARTER: "Community support",
  BASIC: "Email support",
  PRO: "Priority support",
};

const ORDER: PaidPlan[] = ["STARTER", "BASIC", "PRO"];

export default async function PricingPage() {
  // Without Stripe nobody can start with a card: the way in is the free shop, and a plan is ordered from there.
  const card = stripeConfigured();
  const howToPay = card ? null : await planPayWords();
  return (
    <PublicFrame stone="padparadscha">
      <GemBand stone="padparadscha" title="Pay for the size you are">
        <p className={BAND_TEXT}>
          {card
            ? `Free for ${TRIAL_DAYS} days on any plan, card required. After that your plan's price starts by itself. Cancel before the trial ends and you won't be charged.`
            : "Start with a free shop. Take a plan when you need more than that."}
        </p>
        {!card && <Link href="/open-shop" className={`${PRIMARY} mt-6`}>Start with a free shop</Link>}
      </GemBand>

      <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:pt-16">
        {/* The same stone in three sizes: the plans differ in how much business they carry. */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:gap-6">
          {ORDER.map((plan) => {
            const details = PLAN_DETAILS[plan];
            const { who, before, stone } = FOR[plan];
            const [price, per] = details.priceLabel.split("/");
            const chosen = plan === "BASIC";
            const lines = [
              details.maxBranches === null ? "Unlimited branches" : `Up to ${details.maxBranches} branch${details.maxBranches === 1 ? "" : "es"}`,
              details.maxStaff === null ? "Unlimited staff accounts" : `Up to ${details.maxStaff} staff accounts`,
              ...ADDS[plan],
              SUPPORT_LABEL[plan],
            ];
            return (
              <section key={plan} aria-labelledby={`plan-${plan}`} className={`flex flex-col rounded-2xl p-6 sm:p-8 ${chosen ? "gem-tile" : "border border-paper-line bg-paper-field"}`}>
                <div className="flex items-end justify-between gap-4 lg:min-h-[120px]">
                  <div className="self-start">
                    <h2 id={`plan-${plan}`} className="font-gem text-3xl leading-tight">{details.label}</h2>
                    <p className={`mt-1 text-[17px] leading-snug ${chosen ? "" : "text-paper-muted"}`}>{who}</p>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/market/gem/padparadscha.webp" alt="" width={1000} height={1000} className={`h-auto shrink-0 drop-shadow-[0_14px_16px_rgba(0,0,0,.5)] ${stone}`} />
                </div>
                <p className="mt-5 flex flex-wrap items-baseline gap-x-2">
                  <span className="font-gem text-6xl leading-none">{price}</span>
                  <span className="text-[17px]">{per === "mo" ? "a month" : per}{card && ", after the trial"}</span>
                </p>
                <p className="mt-7 min-h-[1.5em] text-[16px] font-semibold">{before ? `Everything in ${before}, and:` : "You get:"}</p>
                <ul className="mt-2 flex-1 text-[16px] leading-snug">
                  {lines.map((line) => (
                    <li key={line} className={`flex items-start gap-3 border-t py-3 ${chosen ? "border-[color-mix(in_srgb,var(--gem)_30%,transparent)]" : "border-paper-line"}`}>
                      <Check size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden />
                      {line}
                    </li>
                  ))}
                </ul>
                {card && (
                  <Link href={`/signup?plan=${plan}`} className={`${chosen ? PRIMARY : SECONDARY} mt-7 min-h-[52px] w-full text-base`}>
                    Start {TRIAL_DAYS}-day free trial
                  </Link>
                )}
              </section>
            );
          })}
        </div>

        {!card && (
          <section aria-labelledby="start" className="pt-20 lg:pt-28">
            <h2 id="start" className={HEADING}>How you start</h2>
            <ol className="mt-8 border-t-2 border-paper-ink lg:grid lg:grid-cols-3 lg:gap-x-10">
              {[
                { title: "Open a free shop", text: "It takes a few minutes and needs no card." },
                { title: "We look at it and approve it", text: `Then you can try ${PLAN_DETAILS.STARTER.label} or ${PLAN_DETAILS.BASIC.label} for ${TRIAL_DAYS} days, also without a card.` },
                { title: "Order the plan you like", text: `We write to you about paying.${howToPay ? ` ${howToPay}` : ""}` },
              ].map(({ title, text }, i) => (
                <li key={title} className="grid grid-cols-[2.2rem_minmax(0,1fr)] border-b border-paper-line py-6 lg:border-b-0">
                  <span aria-hidden="true" className="font-gem text-2xl leading-tight text-gem">{i + 1}</span>
                  <span>
                    <span className="block font-gem text-2xl leading-tight">{title}</span>
                    <span className="mt-1.5 block text-[17px] leading-relaxed text-paper-muted">{text}</span>
                  </span>
                </li>
              ))}
            </ol>
            <Link href="/open-shop" className={`${PRIMARY} mt-8 min-h-[52px] w-full sm:w-auto`}>Start with a free shop</Link>
          </section>
        )}
        <p className="mt-10 text-center text-[16px] text-paper-muted">
          {card && <>Only want to sell a few pieces? <Link href="/open-shop" className="inline-flex min-h-[44px] items-center font-medium text-paper-ink underline underline-offset-4 hover:no-underline">Open a free shop</Link>. </>}Already have an account?{" "}
          <Link href="/login" className="inline-flex min-h-[44px] items-center font-medium text-paper-ink underline underline-offset-4 hover:no-underline">
            Sign in
          </Link>
        </p>
      </div>
    </PublicFrame>
  );
}
