import Link from "next/link";
import { Check } from "@phosphor-icons/react/dist/ssr";
import { planPayWords } from "@/lib/marketCheckout";
import { PLAN_DETAILS, TRIAL_DAYS, stripeConfigured } from "@/lib/stripe";
import { BAND_TEXT, GemBand, PublicFrame } from "@/components/market/PublicFrame";
import { PRIMARY, SECONDARY } from "@/components/market/look";
import type { Plan } from "@prisma/client";

export const metadata = { title: "GemLog OS pricing" };

const FEATURE_ROWS: { label: string; plans: Partial<Record<Plan, true>> }[] = [
  { label: "Inventory, Sales, Customers", plans: { STARTER: true, BASIC: true, PRO: true } },
  { label: "Accounting & Staff/HR", plans: { STARTER: true, BASIC: true, PRO: true } },
  { label: "Reports, Purchasing, Repairs & Custom Orders", plans: { BASIC: true, PRO: true } },
  {
    label: "Creative Hub, Voice Studio, QR Management, Travel, Orders Handling, WhatsApp",
    plans: { PRO: true },
  },
];

const SUPPORT_LABEL: Record<Plan, string> = {
  FREE: "Community support",
  STARTER: "Community support",
  BASIC: "Email support",
  PRO: "Priority support",
};

const ORDER: Plan[] = ["STARTER", "BASIC", "PRO"];

export default async function PricingPage() {
  // Without Stripe nobody can start with a card: the way in is the free shop, and a plan is ordered from there.
  const card = stripeConfigured();
  const howToPay = card ? null : await planPayWords();
  return (
    <PublicFrame stone="padparadscha">
      <GemBand stone="padparadscha" title="Plans for every boutique">
        <p className={BAND_TEXT}>
          {card
            ? `Free for ${TRIAL_DAYS} days on any plan, card required. After that your plan's price starts by itself. Cancel before the trial ends and you won't be charged.`
            : `Start with a free shop, no card needed. Once we have approved it you can try ${PLAN_DETAILS.STARTER.label} or ${PLAN_DETAILS.BASIC.label} for ${TRIAL_DAYS} days, also without a card. Then order the plan you like, and we write to you about paying.${howToPay ? ` ${howToPay}` : ""}`}
        </p>
      </GemBand>

      <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:pt-16">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:gap-6">
          {ORDER.map((plan) => {
            const details = PLAN_DETAILS[plan];
            const chosen = plan === "BASIC";
            const lines = [
              details.maxBranches === null ? "Unlimited branches" : `Up to ${details.maxBranches} branch${details.maxBranches === 1 ? "" : "es"}`,
              details.maxStaff === null ? "Unlimited staff accounts" : `Up to ${details.maxStaff} staff accounts`,
              ...FEATURE_ROWS.filter((row) => row.plans[plan]).map((row) => row.label),
              SUPPORT_LABEL[plan],
            ];
            return (
              <div key={plan} className={`flex flex-col rounded-2xl p-6 sm:p-8 ${chosen ? "gem-tile" : "border border-paper-line bg-paper-field"}`}>
                <h2 className="font-gem text-3xl leading-tight">{details.label}</h2>
                <p className="mt-4 text-2xl font-semibold">
                  {details.priceLabel}
                  {card && <span className="text-[15px] font-normal"> after trial</span>}
                </p>
                <ul className="mb-7 mt-6 flex-1 text-[16px] leading-snug">
                  {lines.map((line) => (
                    <li key={line} className={`flex items-start gap-3 border-t py-3 ${chosen ? "border-[color-mix(in_srgb,var(--gem)_30%,transparent)]" : "border-paper-line"}`}>
                      <Check size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden />
                      {line}
                    </li>
                  ))}
                </ul>
                <Link href={card ? `/signup?plan=${plan}` : "/open-shop"} className={`${chosen ? PRIMARY : SECONDARY} min-h-[52px] w-full text-base`}>
                  {card ? `Start ${TRIAL_DAYS}-day free trial` : "Start with a free shop"}
                </Link>
              </div>
            );
          })}
        </div>
        <p className="mt-10 text-center text-[16px] text-paper-muted">
          Only want to sell a few pieces? <Link href="/open-shop" className="inline-flex min-h-[44px] items-center font-medium text-paper-ink underline underline-offset-4 hover:no-underline">Open a free shop</Link>. Already have an account?{" "}
          <Link href="/login" className="inline-flex min-h-[44px] items-center font-medium text-paper-ink underline underline-offset-4 hover:no-underline">
            Sign in
          </Link>
        </p>
      </div>
    </PublicFrame>
  );
}
