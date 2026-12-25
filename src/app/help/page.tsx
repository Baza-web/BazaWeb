import Link from "next/link";
import { getSession } from "@/lib/auth";
import { SupportForm } from "@/components/support/SupportForm";
import { myTickets, ticketPath } from "@/lib/support";
import { CUSTOMER_STATUS, MAX_MESSAGE, MAX_SUBJECT, SUPPORT_SYSTEMS } from "@/lib/supportRules";
import { askForHelp } from "./actions";
import { HelpFrame } from "./HelpFrame";

export const metadata = { title: "Help", description: "Ask a question about any of our systems, day or night." };
export const dynamic = "force-dynamic";

/** Open to everyone: someone who can't sign in needs help too. Each of our other systems can link here with ?product=. */
export default async function HelpPage({ searchParams }: { searchParams: Promise<{ product?: string }> }) {
  const { product } = await searchParams;
  const session = await getSession();
  const mine = session ? await myTickets(session.staffId) : [];

  return (
    <HelpFrame>
      <div className="card public-form space-y-5">
        <div>
          <h1 className="page-title">How can we help?</h1>
          <p className="mt-1 text-sm text-stone-600">
            Our assistant answers day and night. When a person is needed, it passes your question to our team and the answer comes to the same page.
          </p>
        </div>
        <SupportForm action={askForHelp} submit="Send my question" pending="Sending…">
          <div>
            <label className="label" htmlFor="help-system">
              Which system is it about?
            </label>
            <select className="input min-h-[44px]" id="help-system" name="system" required defaultValue={SUPPORT_SYSTEMS.some((s) => s.key === product) ? product : session ? "gemlog-os" : ""}>
              <option value="" disabled>
                Choose one
              </option>
              {SUPPORT_SYSTEMS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="help-subject">
              What is it about?
            </label>
            <input className="input min-h-[44px]" id="help-subject" name="subject" required minLength={3} maxLength={MAX_SUBJECT} placeholder="Printing QR stickers" />
          </div>
          <div>
            <label className="label" htmlFor="help-message">
              Your question
            </label>
            <textarea className="input" id="help-message" name="message" required minLength={10} maxLength={MAX_MESSAGE} rows={6} aria-describedby="help-message-note" />
            <p id="help-message-note" className="mt-1 text-xs text-stone-600">
              Say what you did and what happened. Never send a password, a code or a card number.
            </p>
          </div>
          {session ? (
            <p className="text-sm text-stone-600">
              Asking as <span className="font-medium text-ink-900">{session.name}</span>, {session.businessName}
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="help-name">
                  Your name
                </label>
                <input className="input min-h-[44px]" id="help-name" name="name" required maxLength={80} autoComplete="name" />
              </div>
              <div>
                <label className="label" htmlFor="help-email">
                  Your email
                </label>
                <input className="input min-h-[44px]" id="help-email" name="email" type="email" required maxLength={200} autoComplete="email" />
              </div>
            </div>
          )}
          <div className="hidden" aria-hidden="true">
            <label>
              Leave this empty
              <input name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
        </SupportForm>
      </div>

      {mine.length > 0 && (
        <section className="card mt-6" aria-labelledby="my-questions">
          <h2 id="my-questions" className="section-title">
            Your questions
          </h2>
          <ul className="mt-2 divide-y divide-stone-100">
            {mine.map((t) => (
              <li key={t.id}>
                <Link href={ticketPath(t.id)} className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm hover:text-brand-700">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {t.number}. {t.subject}
                  </span>
                  <span className="shrink-0 text-xs text-stone-600">{CUSTOMER_STATUS[t.status]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="mt-6 text-center text-sm">
        <Link href={session ? "/dashboard" : "/login"} className="inline-flex min-h-[44px] items-center text-ink-300 hover:text-white">
          {session ? "Back to my business" : "Back to sign in"}
        </Link>
      </p>
    </HelpFrame>
  );
}
