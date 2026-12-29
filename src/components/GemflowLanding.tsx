import Link from "next/link";
import { MarketExplained } from "@/components/market/MarketExplained";
import { PublicFrame } from "@/components/market/PublicFrame";
import { TurningGem } from "@/components/market/TurningGem";
import { StoneLog } from "@/components/StoneLog";
import { marketUrl } from "@/lib/externalApp";
import { publicTerms } from "@/lib/marketCheckout";
import { DAYLIGHT, HEADING, ON_GEM, ON_GEM_QUIET, SECONDARY, TITLE } from "@/components/market/look";
import { PLAN_DETAILS, TRIAL_DAYS, stripeConfigured } from "@/lib/stripe";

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

const POCKET = [
  { file: "pocket-stock", title: "Every stone, with its photo and price", alt: "The stock list on a phone: each stone with its photo, number, branch, price and whether it is in stock." },
  { file: "pocket-orders", title: "What is late, and what is due today", alt: "Orders on a phone: two overdue, one due today, and the late ones listed by name." },
  { file: "pocket-sale", title: "The sale, with the total always in sight", alt: "A new sale on a phone: the customer, the stone, the price, and the total beside the Record sale button." },
];

export async function GemflowLanding() {
  const terms = await publicTerms();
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
              <Link href="/pricing" className={ON_GEM}>Try it free for {TRIAL_DAYS} days</Link>
              <Link href="/login" className={ON_GEM_QUIET}>Sign in to your business</Link>
            </div>
            <p className="mt-4 text-[15px] leading-relaxed text-paper-muted">{stripeConfigured() ? `Every plan starts with ${TRIAL_DAYS} days free. Cancel anytime.` : "No card needed. You start with a free shop."}</p>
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

      <section className="overflow-hidden pt-20 lg:pt-32">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 className={TITLE}>All of it works on your phone</h2>
          <p className="mt-4 max-w-[54ch] text-lg leading-relaxed text-paper-muted">In the shop, at a fair or on the road. Nothing to install: open it in the browser and sign in.</p>
        </div>
        {/* On a phone the three slide sideways; from 640px up they stand beside each other. */}
        <ul className="mx-auto mt-10 flex max-w-7xl snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 pt-1 [scrollbar-width:none] sm:grid sm:grid-cols-3 sm:gap-8 sm:overflow-visible sm:px-6 lg:gap-16" tabIndex={0} aria-label="Three screens on a phone">
          {POCKET.map(({ file, title, alt }, i) => (
            <li key={file} className={`w-[72vw] max-w-[320px] shrink-0 snap-center sm:w-auto sm:max-w-none ${i === 1 ? "lg:translate-y-14" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/about/${file}.webp`} alt={alt} width={780} height={1600} loading="lazy" className="h-auto w-full rounded-[clamp(22px,3.4vw,40px)] border-[clamp(5px,.7vw,9px)] border-black shadow-[0_0_0_1.5px_#444b58,0_40px_70px_rgba(0,0,0,.55)]" />
              <p className="mt-5 text-center text-lg font-semibold leading-snug">{title}</p>
            </li>
          ))}
        </ul>
        <p className="mx-auto mt-6 px-4 text-center text-[15px] text-paper-muted lg:mt-24">Real screens, with made-up stock, people and prices.</p>
      </section>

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

      {market && <MarketExplained terms={terms} market={market} />}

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
