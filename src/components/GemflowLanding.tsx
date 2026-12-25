import Link from "next/link";
import {
  Package,
  Receipt,
  UsersThree,
  Money,
  IdentificationBadge,
  Diamond,
  PaintBrush,
  QrCode,
  Storefront,
} from "@/components/icons";
import { GemflowLogo } from "@/components/GemflowLogo";
import { PLAN_DETAILS, TRIAL_DAYS } from "@/lib/stripe";

const FEATURES: { icon: typeof Package; title: string; blurb: string }[] = [
  { icon: Package, title: "Inventory", blurb: "Every piece tracked, with gemstone attributes and certificates." },
  { icon: Receipt, title: "Sales & till", blurb: "Scan, sell, invoice — in-store or on the go." },
  { icon: UsersThree, title: "Customers", blurb: "See who your best customers are, reward them, and get reminders to follow up." },
  { icon: Money, title: "Accounting", blurb: "Your books, profit and loss, bank matching and payroll." },
  { icon: IdentificationBadge, title: "HR & Staff", blurb: "Attendance, leave, performance reviews, multi-role staff." },
  { icon: Diamond, title: "Production & checks", blurb: "What each piece is made from, gold certificates, and quality checks." },
  { icon: PaintBrush, title: "Creative Hub", blurb: "Social content calendar with AI voice cloning for ads." },
  { icon: QrCode, title: "QR & Travel", blurb: "Scannable product tags, plus tour/experience bookings." },
  { icon: Storefront, title: "Multi-branch & brand", blurb: "Run every location and every brand from one account." },
];

export function GemflowLanding() {
  return (
    <div className="min-h-screen bg-ink-950 bg-[radial-gradient(circle_at_50%_0%,rgba(234,184,104,0.12),transparent_60%)]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 sm:px-8">
        <GemflowLogo size={32} wordmarkClassName="text-lg" />
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/pricing" className="inline-flex min-h-[44px] items-center text-ink-300 hover:text-white">
            Pricing
          </Link>
          <Link href="/login" className="inline-flex min-h-[44px] items-center rounded-lg border border-white/20 px-4 py-2 font-medium text-white transition-colors hover:bg-white/5">
            Sign in
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-4xl px-4 pb-10 pt-12 text-center sm:px-8 sm:pb-14 sm:pt-20">
        <h1 className="text-balance font-display text-4xl font-semibold text-white sm:text-5xl">
          Run your whole jewellery business in one place
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base text-ink-300 sm:text-lg">
          Inventory, sales, accounting, HR, production, and AI-powered marketing — in one platform built for
          boutiques that are serious about growing. Multi-branch, multi-brand, from day one.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href="/pricing" className="btn-primary !px-8 !py-3 !text-base">
            Start {TRIAL_DAYS}-day free trial
          </Link>
          <Link
            href="/login"
            className="rounded-lg border border-white/20 px-8 py-3 text-base font-medium text-white transition-colors hover:bg-white/5"
          >
            Sign in to your business
          </Link>
        </div>
        <p className="mt-4 text-xs text-ink-300">No permanent free tier — every plan starts with {TRIAL_DAYS} days free, cancel anytime.</p>
      </section>

      {/* A real screen of a sample business. On a phone only its left part shows, so the words stay readable. */}
      <figure className="mx-auto max-w-6xl px-4 pb-16 sm:px-8 sm:pb-24">
        <div className="overflow-hidden rounded-2xl border border-brand-300/30 shadow-[0_0_90px_-10px_rgba(234,184,104,0.28)]">
          <img
            src="/about/inventory.webp"
            alt="The inventory page: a search box, and a list of gems with their price and whether they are in stock. The menu on the left opens stock, certification, sales, workshop and money."
            width={1280}
            height={800}
            className="block h-auto w-[190%] max-w-none sm:w-full"
          />
        </div>
        <figcaption className="mt-4 text-center text-sm text-ink-300">The inventory page, with sample stock.</figcaption>
      </figure>

      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-8">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, blurb }) => (
            <div key={title} className="rounded-2xl border border-white/10 bg-ink-900/60 p-6">
              <Icon size={24} className="text-brand-300" aria-hidden="true" />
              <h3 className="mt-3 font-display text-lg font-semibold text-white">{title}</h3>
              <p className="mt-1.5 text-sm text-ink-300">{blurb}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 pb-24 text-center sm:px-8">
        <h2 className="font-display text-2xl font-semibold text-white sm:text-3xl">Plans that scale with you</h2>
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {(["STARTER", "BASIC", "PRO"] as const).map((plan) => (
            <div key={plan} className="rounded-xl border border-white/10 bg-ink-900/60 p-5">
              <p className="font-display text-base font-semibold text-white">{PLAN_DETAILS[plan].label}</p>
              <p className="mt-1 text-2xl font-semibold text-white">{PLAN_DETAILS[plan].priceLabel}</p>
            </div>
          ))}
        </div>
        <Link href="/pricing" className="btn-primary mt-8 !px-8 !py-3 !text-base">
          See full plan details
        </Link>
      </section>

      <footer className="border-t border-white/10 py-8 text-center text-xs text-ink-300">
        GemLog OS, a product of Baza Boutique.
      </footer>
    </div>
  );
}
