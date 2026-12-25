import Link from "next/link";
import { Check } from "@phosphor-icons/react/dist/ssr";
import { PLAN_DETAILS, TRIAL_DAYS } from "@/lib/stripe";
import { GemflowLogo } from "@/components/GemflowLogo";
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
    <div className="min-h-screen bg-ink-950 bg-[radial-gradient(circle_at_50%_0%,rgba(234,184,104,0.12),transparent_60%)] px-4 py-16 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-12 text-center">
          <div className="flex justify-center">
            <GemflowLogo size={48} wordmarkClassName="text-xl" />
          </div>
          <h1 className="mt-6 font-display text-3xl font-semibold text-white sm:text-4xl">
            Plans for every boutique
          </h1>
          <p className="mt-3 text-sm text-ink-300 sm:text-base">
            Free for {TRIAL_DAYS} days on any plan, card required — then your plan&apos;s price kicks in
            automatically. Cancel anytime before the trial ends and you won&apos;t be charged.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          {ORDER.map((plan) => {
            const details = PLAN_DETAILS[plan];
            const isPopular = plan === "BASIC";
            return (
              <div
                key={plan}
                className={`relative flex flex-col rounded-2xl border p-6 ${
                  isPopular ? "border-brand-300 bg-ink-900 shadow-gold" : "border-white/10 bg-ink-900/60"
                }`}
              >
                {isPopular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-600 px-3 py-1 text-xs font-medium text-white">
                    Most popular
                  </span>
                )}
                <h2 className="font-display text-xl font-semibold text-white">{details.label}</h2>
                <p className="mt-2 text-3xl font-semibold text-white">
                  {details.priceLabel}
                  <span className="text-sm font-normal text-ink-300"> after trial</span>
                </p>
                <p className="mt-3 text-sm text-ink-300">{details.blurb}</p>

                <ul className="mt-6 flex-1 space-y-3 text-sm text-ink-200">
                  <li className="flex items-start gap-2">
                    <Check size={18} weight="bold" className="mt-0.5 shrink-0 text-brand-300" aria-hidden />
                    {details.maxBranches === null
                      ? "Unlimited branches"
                      : `Up to ${details.maxBranches} branch${details.maxBranches === 1 ? "" : "es"}`}
                  </li>
                  <li className="flex items-start gap-2">
                    <Check size={18} weight="bold" className="mt-0.5 shrink-0 text-brand-300" aria-hidden />
                    {details.maxStaff === null ? "Unlimited staff accounts" : `Up to ${details.maxStaff} staff accounts`}
                  </li>
                  {FEATURE_ROWS.filter((row) => row.plans[plan]).map((row) => (
                    <li key={row.label} className="flex items-start gap-2">
                      <Check size={18} weight="bold" className="mt-0.5 shrink-0 text-brand-300" aria-hidden />
                      {row.label}
                    </li>
                  ))}
                  <li className="flex items-start gap-2">
                    <Check size={18} weight="bold" className="mt-0.5 shrink-0 text-brand-300" aria-hidden />
                    {SUPPORT_LABEL[plan]}
                  </li>
                </ul>

                <Link
                  href={`/signup?plan=${plan}`}
                  className={
                    isPopular
                      ? "btn-primary mt-6 min-h-[44px] w-full text-center"
                      : "mt-6 inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-white/20 px-4 py-2 text-center text-sm font-medium text-white transition-colors hover:bg-white/5"
                  }
                >
                  Start {TRIAL_DAYS}-day free trial
                </Link>
              </div>
            );
          })}
        </div>

        <p className="mt-10 text-center text-sm text-ink-300">
          Already have an account?{" "}
          <Link href="/login" className="inline-flex min-h-[44px] items-center text-brand-300 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
