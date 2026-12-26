import Link from "next/link";
import { redirect } from "next/navigation";
import { Check } from "@phosphor-icons/react/dist/ssr";
import { SupportForm } from "@/components/support/SupportForm";
import { requireSessionOrRedirect } from "@/lib/auth";
import { db } from "@/lib/db";
import { wordsReady } from "@/lib/listingHelp";
import { PLAN_STONES } from "@/lib/listingHelpRules";
import { planPayWords } from "@/lib/marketCheckout";
import { PAID_PLANS, PLAN_DETAILS, TRIAL_DAYS, type PaidPlan } from "@/lib/stripe";
import { FREE_SHOP_PIECES, onlyFreeShop } from "@/lib/tools";
import { ACCESS, PLAN_GIVES, isTryPlan, mayTry, mayUpgrade, onTrial } from "@/lib/upgradeRules";
import { isMarketApart } from "@/lib/storefront";
import { formatDateTime } from "@/lib/utils";
import { orderPlan, startFreeDays, takeOrderBack } from "./actions";

export const metadata = { title: "The full system" };

const FIRST_STEPS = [
  { href: "/inventory", name: "Inventory", what: "Your shop's pieces are there already. Add what each one cost you." },
  { href: "/inventory/labels", name: "QR stickers", what: "Choose a size and print them." },
  { href: "/sales/new", name: "New sale", what: "Write an invoice. The piece leaves your stock and the marketplace." },
  { href: "/accounting", name: "Accounting", what: "Your sales are written down there by themselves." },
];

/** From the free shop to the whole system: try it, then order a plan. A business that has a plan already manages it under Settings. */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ started?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!session.roles.includes("OWNER")) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const [{ started }, howToPay, business] = await Promise.all([
    searchParams,
    planPayWords(),
    db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { ...ACCESS, marketStatus: true, practiceFilledAt: true, askedPlan: true, askedPlanAt: true, whatsappContactNumber: true } }),
  ]);
  if (!onlyFreeShop(business.tools)) redirect("/settings");
  const trying = onTrial(business);
  const canTry = mayTry(business);
  const canOrder = mayUpgrade(business);
  const asked = business.askedPlan;

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="page-title">{trying ? "Keep the full system" : "The full system"}</h1>
        <p className="mt-1 max-w-2xl text-sm text-stone-600">
          {trying && business.trialEndsAt
            ? `You are trying ${PLAN_DETAILS[business.trialPlan!].label} until ${formatDateTime(business.trialEndsAt)}. After that you have your free shop again, by itself. Nothing is deleted.`
            : canTry
              ? `Stock, stickers, sales and accounts, with the sign-in you have. Your shop, its address, orders and reviews stay as they are. Try it for ${TRIAL_DAYS} days: no card, and nothing to cancel.`
              : business.trialEndsAt
                ? "Your free days are over. Everything you wrote is kept, and opens again with a plan."
                : "Stock, stickers, sales and accounts, with the sign-in you have."}
        </p>
      </div>

      {!canOrder && (
        <p role="status" className="card max-w-2xl text-sm text-stone-700">
          {business.practiceFilledAt ? "This is a practice account, so it can't order." : "We look at every new shop first. When yours is approved, you can start here."}
        </p>
      )}

      {started && trying && (
        <section aria-labelledby="first" className="card max-w-2xl">
          <h2 id="first" className="section-title">It is on. Start here</h2>
          {(await isMarketApart()) && <p className="mt-1 text-sm text-stone-600">These pages are at GemLog OS. Sign in there with the same email and password.</p>}
          <ul className="mt-2 divide-y divide-stone-100">
            {FIRST_STEPS.map((s) => (
              <li key={s.href} className="py-3">
                <Link href={s.href} className="font-medium text-brand-700 underline">
                  {s.name}
                </Link>
                <p className="text-sm text-stone-600">{s.what}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {asked && (
        <section aria-labelledby="order" className="card max-w-2xl space-y-3">
          <h2 id="order" className="section-title">You ordered {PLAN_DETAILS[asked].label}</h2>
          <p className="text-sm text-stone-700">
            {PLAN_DETAILS[asked].priceLabel}, ordered {formatDateTime(business.askedPlanAt!)}. We write to you
            {business.whatsappContactNumber ? ` on WhatsApp, +${business.whatsappContactNumber},` : " by email"} about how to pay, and switch it on when the money has arrived.{howToPay && ` ${howToPay}`}
          </p>
          <SupportForm action={takeOrderBack} submit="Take the order back" pending="Saving…" secondary>
            {null}
          </SupportForm>
        </section>
      )}

      <ul className="grid gap-4 md:grid-cols-3">
        {PAID_PLANS.map((plan) => (
          <PlanCard key={plan} plan={plan} current={trying && business.trialPlan === plan}>
            {!canOrder || asked === plan ? null : canTry && isTryPlan(plan) ? (
              <SupportForm action={startFreeDays.bind(null, plan)} submit={`Try ${PLAN_DETAILS[plan].label} free`} pending="Opening…" secondary={plan !== "STARTER"}>
                {null}
              </SupportForm>
            ) : (
              <SupportForm action={orderPlan.bind(null, plan)} submit={`Order ${PLAN_DETAILS[plan].label}`} pending="Sending…" secondary={canTry || Boolean(asked) || plan !== (business.trialPlan ?? "STARTER")}>
                {null}
              </SupportForm>
            )}
          </PlanCard>
        ))}
      </ul>

      <p className="max-w-2xl text-sm text-stone-600">
        Ordering doesn&apos;t take any money by itself. {howToPay && `${howToPay} `}Your free shop stays free for as long as you like, with up to {FREE_SHOP_PIECES} pieces. Questions?{" "}
        <Link href="/help?product=gemlog-os" className="font-medium text-brand-700 underline">
          Write to us
        </Link>
        .
      </p>
    </div>
  );
}

function PlanCard({ plan, current, children }: { plan: PaidPlan; current: boolean; children: React.ReactNode }) {
  const { label, priceLabel, maxBranches, maxStaff } = PLAN_DETAILS[plan];
  const people = maxStaff === null ? "As many people and branches as you like" : `${maxStaff} people, ${maxBranches} ${maxBranches === 1 ? "branch" : "branches"}`;
  const helper = `Listing helper for ${PLAN_STONES[plan].toLocaleString("en")} stones a month: ${wordsReady() ? "clean backgrounds, names, texts and posts" : "clean backgrounds for your photos"}`;
  return (
    <li className={`card flex flex-col ${current ? "ring-2 ring-brand-500" : ""}`}>
      <h2 className="section-title">{label}</h2>
      <p className="mt-1 text-2xl font-semibold text-ink-900">
        {priceLabel.replace("/mo", "")}
        <span className="text-sm font-normal text-stone-600"> a month</span>
      </p>
      {current && <p className="mt-1 text-sm font-medium text-brand-700">You are trying this one</p>}
      <ul className="mb-5 mt-4 flex-1 space-y-2 text-sm text-stone-700">
        {[...PLAN_GIVES[plan], helper, people].map((line) => (
          <li key={line} className="flex gap-2">
            <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-brand-600" aria-hidden="true" />
            {line}
          </li>
        ))}
      </ul>
      {children}
    </li>
  );
}
