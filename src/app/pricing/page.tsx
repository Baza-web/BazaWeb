import Link from "next/link";
import { Check } from "@phosphor-icons/react/dist/ssr";
import { PLAN_DETAILS, TRIAL_DAYS } from "@/lib/stripe";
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

export default function PricingPage() {
  return (
    <PublicFrame stone="padparadscha">
      <GemBand stone="padparadscha" title="Plans for every boutique">
        <p className={BAND_TEXT}>
          Free for {TRIAL_DAYS} days on any plan, card required. After that your plan&apos;s price starts by itself. Cancel before the trial ends and you won&apos;t be charged.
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
              <div key={plan} className={`flex flex-col rounded-3xl p-6 sm:p-8 ${chosen ? "bg-gem text-gem-ink" : "border border-paper-line"}`}>
                <h2 className="font-caslon text-4xl leading-none">{details.label}</h2>
                <p className="mt-4 text-2xl font-semibold">
                  {details.priceLabel}
                  <span className="text-[15px] font-normal"> after trial</span>
                </p>
                <p className="mt-3 text-[17px] leading-relaxed">{details.blurb}</p>
                <ul className="mb-7 mt-6 flex-1 text-[16px] leading-snug">
                  {lines.map((line) => (
                    <li key={line} className={`flex items-start gap-3 border-t py-3 ${chosen ? "border-[color-mix(in_srgb,var(--gem-ink)_30%,transparent)]" : "border-paper-line"}`}>
                      <Check size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden />
                      {line}
                    </li>
                  ))}
                </ul>
                <Link href={`/signup?plan=${plan}`} className={`${chosen ? PRIMARY : SECONDARY} min-h-[52px] w-full text-base`}>
                  Start {TRIAL_DAYS}-day free trial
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
