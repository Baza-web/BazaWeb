import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { MarketShell } from "@/components/market/MarketShell";
import { FORM_ERROR, HELP, LABEL, PROBLEM, TEXTAREA } from "@/components/market/form";
import { FIELD, PRIMARY } from "@/components/market/look";
import { REPORT_LENGTH, REPORT_REASONS } from "@/lib/marketTrustRules";
import { isMarketplaceHost, marketplaceCategories, publicItem } from "@/lib/storefront";
import { sendReport } from "./actions";

export const metadata: Metadata = { title: "Report this piece", robots: { index: false } };

export default async function ReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { id } = await params;
  const item = (await isMarketplaceHost()) ? await publicItem({ id }) : null;
  if (!item) notFound();
  const [stocked, { sent }] = await Promise.all([marketplaceCategories(), searchParams]);
  return (
    <MarketShell stocked={stocked}>
      <div className="mx-auto max-w-2xl px-4 pt-6 sm:px-6 lg:pt-10">
        {sent ? (
          <div role="status">
            <h1 className="text-3xl font-bold leading-[1.05] tracking-tight sm:text-4xl">Thank you. We have it.</h1>
            <p className="mt-3 text-[17px] leading-relaxed text-paper-muted">A person from our team looks at the piece and decides. The shop isn&apos;t told who wrote.</p>
            <Link href="/" className={`${PRIMARY} mt-6`}>Back to the marketplace</Link>
          </div>
        ) : (
          <>
            <h1 className="text-3xl font-bold leading-[1.05] tracking-tight sm:text-4xl">Report this piece</h1>
            <p className="mt-3 leading-relaxed [overflow-wrap:anywhere]"><strong>{item.name}</strong>, from {item.business.name}</p>
            <p className="mt-2 leading-relaxed text-paper-muted">Only our team reads this. The shop isn&apos;t told who wrote.</p>
            <FieldForm action={sendReport.bind(null, item.id)} submit="Send the report" pending="Sending…" className="mt-6 space-y-6" buttonClassName={`${PRIMARY} w-full sm:w-auto`} errorClassName={FORM_ERROR}>
              <fieldset aria-describedby="reason-problem">
                <legend className={LABEL}>What is wrong?</legend>
                <div className="border-t border-paper-ink">
                  {REPORT_REASONS.map((r) => (
                    <label key={r.key} className="flex min-h-[52px] cursor-pointer items-start gap-3 border-b border-paper-line px-2 py-3 hover:bg-paper-pale has-[:checked]:bg-paper-pale">
                      <input type="radio" name="reason" value={r.key} className="mt-0.5 h-5 w-5 shrink-0 accent-paper-blue" />
                      <span>
                        <span className="block font-medium">{r.label}</span>
                        {r.help && <span className="block text-[14px] leading-snug text-paper-muted">{r.help}</span>}
                      </span>
                    </label>
                  ))}
                </div>
                <FieldError name="reason" className={PROBLEM} />
              </fieldset>
              <div>
                <label className={LABEL} htmlFor="body">What did you see? How do you know?</label>
                <textarea id="body" name="body" rows={4} maxLength={REPORT_LENGTH} className={TEXTAREA} aria-describedby="body-problem" />
                <FieldError name="body" className={PROBLEM} />
              </div>
              <div>
                <label className={LABEL} htmlFor="email">Your email, if we may ask you something</label>
                <input id="email" name="email" type="email" maxLength={200} autoComplete="email" className={FIELD} aria-describedby="email-help email-problem" />
                <p id="email-help" className={HELP}>You can leave this empty.</p>
                <FieldError name="email" className={PROBLEM} />
              </div>
              <div className="hidden" aria-hidden="true">
                <label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label>
              </div>
            </FieldForm>
            <p className="mt-6 text-[15px] leading-relaxed text-paper-muted">
              Is it about something you ordered? Write to the shop under <Link href="/my-orders" className="font-medium underline underline-offset-4 hover:no-underline">My orders</Link> first.
            </p>
          </>
        )}
      </div>
    </MarketShell>
  );
}
