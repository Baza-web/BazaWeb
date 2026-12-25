import { CurrencySelect } from "@/components/CurrencySelect";
import { suggestedCurrency } from "@/lib/viewerCurrency";
import { signup } from "./actions";
import { PLAN_DETAILS, TRIAL_DAYS, isPaidPlan, type PaidPlan } from "@/lib/stripe";
import { GemflowLogo } from "@/components/GemflowLogo";

export const metadata = { title: "Sign up to GemLog OS" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; error?: string; canceled?: string }>;
}) {
  const { plan: planParam, error, canceled } = await searchParams;
  const plan: PaidPlan = isPaidPlan(planParam ?? "") ? (planParam as PaidPlan) : "STARTER";
  const details = PLAN_DETAILS[plan];
  const suggested = await suggestedCurrency();

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-950 bg-[radial-gradient(circle_at_50%_0%,rgba(234,184,104,0.12),transparent_60%)] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="flex justify-center">
            <GemflowLogo size={52} wordmarkClassName="text-xl" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-semibold text-white">Open your account</h1>
          <p className="mt-1 text-sm text-ink-300">
            {details.label} plan — {TRIAL_DAYS} days free, then {details.priceLabel}
          </p>
        </div>
        <div className="card public-form space-y-4">
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {canceled && !error && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
              Checkout was canceled — no charge was made. You can try again below.
            </p>
          )}
          <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs text-stone-600">
            After this form, you&apos;ll be taken to Stripe&apos;s secure checkout to enter payment details — we
            never see or store your card number. You won&apos;t be charged for {TRIAL_DAYS} days, and can cancel
            anytime before then at no cost.
          </p>

          <form action={signup} className="space-y-4">
            <input type="hidden" name="plan" value={plan} />
            <fieldset>
              <legend className="label">What do you do?</legend>
              {[
                { value: "SHOP", label: "Jewellery shop or boutique" },
                { value: "TRADER", label: "Gem trader" },
              ].map((option) => (
                <label key={option.value} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-800">
                  <input
                    type="radio"
                    name="kind"
                    value={option.value}
                    defaultChecked={option.value === "SHOP"}
                    className="h-5 w-5 shrink-0 border-stone-300"
                  />
                  {option.label}
                </label>
              ))}
              <p className="text-xs text-stone-600">Sets up your menu. You can change it later in Settings.</p>
            </fieldset>
            <div>
              <label className="label" htmlFor="businessName">
                Business name
              </label>
              <input className="input" id="businessName" name="businessName" required placeholder="Gem Boutique" />
            </div>
            <div>
              <label className="label" htmlFor="ownerName">
                Your name
              </label>
              <input className="input" id="ownerName" name="ownerName" placeholder="Owner (default)" />
            </div>
            <div>
              <label className="label" htmlFor="ownerEmail">
                Your email
              </label>
              <input className="input" id="ownerEmail" name="ownerEmail" type="email" required autoComplete="email" />
            </div>
            <div>
              <label className="label" htmlFor="ownerPassword">
                Password
              </label>
              <input
                className="input"
                id="ownerPassword"
                name="ownerPassword"
                type="password"
                minLength={10}
                aria-describedby="ownerPassword-hint"
                required
                autoComplete="new-password"
              />
              <p id="ownerPassword-hint" className="mt-1 text-xs text-stone-600">At least 10 characters.</p>
            </div>
            <div>
              <label className="label" htmlFor="currency">
                Currency for your accounts
              </label>
              <CurrencySelect id="currency" suggested={suggested} />
              <p className="mt-1 text-xs text-stone-600">
                {suggested ? "Suggested from your country. Change it if it isn't right. " : ""}You can still price stones and take payments in other
                currencies.
              </p>
            </div>
            <button type="submit" className="btn-primary w-full">
              Continue to payment
            </button>
          </form>
        </div>
        <p className="mt-4 text-center text-sm text-ink-300">
          Already have an account? <a href="/login" className="inline-flex min-h-[44px] items-center text-brand-300 hover:underline">Sign in</a> ·{" "}
          <a href="/pricing" className="inline-flex min-h-[44px] items-center text-brand-300 hover:underline">
            Change plan
          </a>
        </p>
      </div>
    </div>
  );
}
