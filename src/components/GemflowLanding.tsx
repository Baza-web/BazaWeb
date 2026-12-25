import Link from "next/link";
import { BAND_TEXT, GemBand, PublicFrame } from "@/components/market/PublicFrame";
import { HEADING, ON_GEM, ON_GEM_QUIET, SECONDARY, TITLE } from "@/components/market/look";
import { PLAN_DETAILS, TRIAL_DAYS } from "@/lib/stripe";

const FEATURES: { title: string; blurb: string }[] = [
  { title: "Inventory", blurb: "Every piece tracked, with gemstone attributes and certificates." },
  { title: "Sales & till", blurb: "Scan, sell, invoice, in the shop or on the go." },
  { title: "Customers", blurb: "See who your best customers are, reward them, and get reminders to follow up." },
  { title: "Accounting", blurb: "Your books, profit and loss, bank matching and payroll." },
  { title: "HR & Staff", blurb: "Attendance, leave, performance reviews, staff with more than one role." },
  { title: "Production & checks", blurb: "What each piece is made from, gold certificates, and quality checks." },
  { title: "Creative Hub", blurb: "Social content calendar with AI voice cloning for ads." },
  { title: "QR & Travel", blurb: "Product tags to scan, plus tour and experience bookings." },
  { title: "Branches & brands", blurb: "Run every location and every brand from one account." },
];

export function GemflowLanding() {
  return (
    <PublicFrame stone="ruby">
      <GemBand stone="ruby" title="Run your whole jewellery business in one place" large>
        <p className={BAND_TEXT}>
          GemLog OS is the system behind the shop: stock, sales, accounts, staff, workshop and marketing, for one branch or many.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/pricing" className={ON_GEM}>Start {TRIAL_DAYS}-day free trial</Link>
          <Link href="/login" className={ON_GEM_QUIET}>Sign in to your business</Link>
        </div>
        <p className="mt-4 text-[15px] leading-relaxed">Every plan starts with {TRIAL_DAYS} days free. Cancel anytime.</p>
      </GemBand>

      {/* A real screen of a sample business. On a phone only its left part shows, so the words stay readable. */}
      <figure className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:pt-20">
        <div className="overflow-hidden rounded-3xl border border-paper-line shadow-[0_30px_60px_-30px_rgba(16,19,24,.45)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/about/inventory.webp" alt="The inventory page: a search box, and a list of gems with their price and whether they are in stock." width={1600} height={1000} loading="lazy" className="block h-auto w-[190%] max-w-none sm:w-full" />
        </div>
        <figcaption className="mt-4 text-center text-[15px] text-paper-muted">The inventory page, with sample stock.</figcaption>
      </figure>

      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:pt-32">
        <h2 className={TITLE}>What it does for you</h2>
        <ul className="mt-8 border-t-2 border-paper-ink sm:grid sm:grid-cols-2 sm:gap-x-14 lg:grid-cols-3">
          {FEATURES.map(({ title, blurb }) => (
            <li key={title} className="border-b border-paper-line py-6">
              <h3 className="font-caslon text-3xl leading-tight">{title}</h3>
              <p className="mt-1.5 text-[17px] leading-relaxed text-paper-muted">{blurb}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:pt-32">
        <h2 className={HEADING}>Plans that scale with you</h2>
        <dl className="mt-8 border-t-2 border-paper-ink">
          {(["STARTER", "BASIC", "PRO"] as const).map((plan) => (
            <div key={plan} className="flex items-baseline justify-between gap-6 border-b border-paper-line py-4">
              <dt className="font-caslon text-3xl">{PLAN_DETAILS[plan].label}</dt>
              <dd className="text-right text-xl font-semibold">{PLAN_DETAILS[plan].priceLabel}</dd>
            </div>
          ))}
        </dl>
        <Link href="/pricing" className={`${SECONDARY} mt-8 min-h-[52px] px-7`}>See full plan details</Link>
      </section>
    </PublicFrame>
  );
}
