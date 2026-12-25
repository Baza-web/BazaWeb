import Link from "next/link";
import { BAND_TEXT, GemBand, PublicFrame } from "@/components/market/PublicFrame";
import { DAYLIGHT, HEADING, ON_GEM, ON_GEM_QUIET, SECONDARY, TITLE } from "@/components/market/look";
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

const SCREENS = [
  { title: "Know where every stone is", text: "Each piece with its number, branch and price, and whether it is in stock, reserved or at the lab.", wide: "stock-list-computer", phone: "stock-list-phone", alt: "The stock list: each stone with its number, branch, price and where it is." },
  { title: "See who has paid and who hasn't", text: "Every sale in one list: paid, part paid or unpaid. Open one to see what is still to come.", wide: "sales-computer", phone: "sale-invoice-phone", alt: "Sales: what was sold, the total and what is still to pay." },
  { title: "Print a label for each stone", text: "Choose your sticker size and see it before you print. The QR code opens that stone's own page.", wide: "print-labels-computer", phone: "print-labels-phone", alt: "Labels with a QR code, ready to print at their exact size." },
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

      {/* Real screens of a made-up business, by AGENT EDITOR. A phone gets the phone's own screen. */}
      <div className={`${DAYLIGHT} py-14 lg:py-24`}>
      <div className="mx-auto max-w-7xl space-y-20 px-4 sm:px-6 lg:space-y-28">
        {SCREENS.map(({ title, text, wide, phone, alt }, i) => (
          <section key={title} className="grid items-center gap-x-16 gap-y-7 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:even:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className={i % 2 ? "lg:order-last" : ""}>
              <h2 className={HEADING}>{title}</h2>
              <p className="mt-4 max-w-md text-lg leading-relaxed text-paper-muted">{text}</p>
            </div>
            <picture>
              <source media="(max-width: 639px)" srcSet={`/about/${phone}.webp`} width={780} height={1600} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/about/${wide}.webp`} alt={alt} width={1600} height={1000} loading="lazy" className="mx-auto h-auto w-[72vw] rounded-2xl border border-paper-line shadow-[0_30px_60px_-30px_rgba(15,23,42,.45)] sm:w-full" />
            </picture>
          </section>
        ))}
        <p className="!mt-8 text-center text-[15px] text-paper-muted">Real screens, with made-up stock, people and prices.</p>
      </div>
      </div>

      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:pt-32">
        <h2 className={TITLE}>And the rest of the business</h2>
        <ul className="mt-8 border-t-2 border-paper-ink sm:grid sm:grid-cols-2 sm:gap-x-14 lg:grid-cols-3">
          {FEATURES.map(({ title, blurb }) => (
            <li key={title} className="border-b border-paper-line py-6">
              <h3 className="font-gem text-2xl leading-tight">{title}</h3>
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
