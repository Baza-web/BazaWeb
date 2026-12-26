import Link from "next/link";
import { PublicFrame } from "@/components/market/PublicFrame";
import { SHOWPIECES } from "@/components/market/showpieces";
import { TurningGem } from "@/components/market/TurningGem";
import { StoneLog } from "@/components/StoneLog";
import { marketUrl } from "@/lib/externalApp";
import { DAYLIGHT, HEADING, ON_GEM, ON_GEM_QUIET, SECONDARY, TITLE } from "@/components/market/look";
import { PLAN_DETAILS, TRIAL_DAYS } from "@/lib/stripe";

const FEATURES: { title: string; blurb: string }[] = [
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
  const market = marketUrl();
  return (
    <PublicFrame stone="sapphire">
      <section className="gem-glow relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl items-center px-4 pb-14 pt-4 sm:px-6 lg:min-h-[min(calc(100svh-64px),760px)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-x-10 lg:pb-20">
          <div>
            <h1 className="font-gem text-[2.7rem] leading-[1] [text-wrap:balance] sm:text-7xl xl:text-[5.4rem]">One stone, its whole life on one page.</h1>
            <p className="mt-6 max-w-[46ch] text-lg leading-relaxed text-paper-muted sm:text-xl">
              Bought, cut, tested, labelled, sold and paid. GemLog OS keeps the record, and shows who has the stone now.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/pricing" className={ON_GEM}>Start {TRIAL_DAYS}-day free trial</Link>
              <Link href="/login" className={ON_GEM_QUIET}>Sign in to your business</Link>
            </div>
            <p className="mt-4 text-[15px] leading-relaxed text-paper-muted">Every plan starts with {TRIAL_DAYS} days free. Cancel anytime.</p>
          </div>
          <div className="order-first mx-auto w-[min(66vw,300px)] lg:order-none lg:w-full lg:max-w-[500px]">
            <TurningGem still="/market/gem/sapphire.webp" small="/market/gem/sapphire-s.webp" turning="/market/gem/sapphire-turn.webp" alt="A cut blue sapphire" first className="aspect-square w-full" />
            <p className="hidden text-center text-[17px] text-paper-muted lg:block">
              <span className="font-semibold text-paper-ink">LG148</span>, blue sapphire, oval, 3.12 ct
            </p>
          </div>
        </div>
      </section>

      <div className={`${DAYLIGHT} lg:pt-24`}>
        <StoneLog />
      </div>

      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:pt-32">
        <h2 className={TITLE}>It runs the rest of the business too</h2>
        <ul className="mt-8 border-t-2 border-paper-ink sm:grid sm:grid-cols-2 sm:gap-x-14 lg:grid-cols-3">
          {FEATURES.map(({ title, blurb }) => (
            <li key={title} className="border-b border-paper-line py-6">
              <h3 className="font-gem text-2xl leading-tight">{title}</h3>
              <p className="mt-1.5 text-[17px] leading-relaxed text-paper-muted">{blurb}</p>
            </li>
          ))}
        </ul>
      </section>

      {market && (
        <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:pt-32">
          <div className="gem-glow rounded-3xl border border-paper-line px-5 py-10 sm:px-12 lg:py-16">
            <h2 className={TITLE}>And buyers can find it</h2>
            <p className="mt-4 max-w-[54ch] text-lg leading-relaxed text-paper-muted">
              Mark a stone as public and it is also on GemLog Marketplace, where anyone can search without an account. You choose which ones. The rest of your stock stays private.
            </p>
            <ul aria-hidden="true" className="mt-8 grid grid-cols-6 gap-3 sm:gap-5 lg:grid-cols-12">
              {SHOWPIECES.map((s) => (
                <li key={s.key}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/market/gem/${s.key}-s.webp`} alt="" width={88} height={88} loading="lazy" className="h-auto w-full" />
                </li>
              ))}
            </ul>
            <a href={market} className={`${ON_GEM} mt-9`}>Go to GemLog Marketplace</a>
          </div>
        </section>
      )}

      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:pt-32">
        <h2 className={HEADING}>What it costs</h2>
        <dl className="mt-8 border-t-2 border-paper-ink">
          {(["STARTER", "BASIC", "PRO"] as const).map((plan) => (
            <div key={plan} className="flex items-baseline justify-between gap-6 border-b border-paper-line py-4">
              <dt className="font-gem text-2xl">{PLAN_DETAILS[plan].label}</dt>
              <dd className="text-right text-xl font-semibold">{PLAN_DETAILS[plan].priceLabel}</dd>
            </div>
          ))}
        </dl>
        <Link href="/pricing" className={`${SECONDARY} mt-8 min-h-[52px] px-7`}>See full plan details</Link>
      </section>
    </PublicFrame>
  );
}
