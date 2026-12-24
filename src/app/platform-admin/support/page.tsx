import Link from "next/link";
import { aiConfigured } from "@/lib/ai";
import { requireSessionOrRedirect } from "@/lib/auth";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { KeepFresh } from "@/components/support/KeepFresh";
import { SupportForm } from "@/components/support/SupportForm";
import { supportGuides, supportInbox } from "@/lib/support";
import { MAX_GUIDE, SUPPORT_SYSTEMS, supportSystem } from "@/lib/supportRules";
import { formatDateTime } from "@/lib/utils";
import { NoAccess, PlatformFrame } from "../PlatformFrame";
import { teachAssistant } from "./actions";

export const metadata = { title: "Customer support" };

const TABS = [
  { key: "waiting", label: "Needs you" },
  { key: "open", label: "With the assistant" },
  { key: "solved", label: "Solved" },
] as const;

const EMPTY = {
  waiting: "Nobody is waiting for you.",
  open: "No open questions. New ones appear here, and the assistant answers them first.",
  solved: "Nothing solved yet.",
};

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const session = await requireSessionOrRedirect();
  if (!(await isPlatformSuperadmin(session))) return <NoAccess />;

  const tab = TABS.find((t) => t.key === show)?.key ?? "waiting";
  const [inbox, guides] = await Promise.all([supportInbox(tab), supportGuides()]);
  const on = aiConfigured();
  const count = { waiting: inbox.waiting, open: inbox.open, solved: null };

  return (
    <PlatformFrame title="Platform Admin: customer support">
      <KeepFresh seconds={30} />
      <div>
        <h1 className="page-title">Customer support</h1>
        <p className="text-sm text-stone-600">
          Questions from the customers of all your systems. They ask at{" "}
          <Link href="/help" className="font-medium text-brand-700 underline">
            /help
          </Link>
          ; the assistant answers day and night and passes you what needs a person.
        </p>
      </div>

      {on ? (
        <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          The assistant is on. Solved in the last 7 days: {inbox.solvedWeek}, of which {inbox.solvedByAssistant} without you.
        </p>
      ) : (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          The assistant is off, because the server has no AI key yet. Every question comes straight to you. To switch it on, add ANTHROPIC_API_KEY or GOOGLE_AI_API_KEY on the server.
        </p>
      )}

      <nav aria-label="Which questions" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/platform-admin/support?show=${t.key}`}
            aria-current={t.key === tab ? "page" : undefined}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 text-sm font-medium ${t.key === tab ? "bg-ink-950 text-white" : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"}`}
          >
            {t.label}
            {count[t.key] !== null && <span className={t.key === tab ? "text-amber-300" : "text-stone-600"}>{count[t.key]}</span>}
          </Link>
        ))}
      </nav>

      <div className="card overflow-hidden !p-0">
        {inbox.tickets.length === 0 ? (
          <p className="p-5 text-sm text-stone-600">{EMPTY[tab]}</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {inbox.tickets.map((t) => (
              <li key={t.id}>
                <Link href={`/platform-admin/support/${t.id}`} className="block px-5 py-4 hover:bg-stone-50">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-medium text-ink-900 [overflow-wrap:anywhere]">
                      {t.number}. {t.subject}
                    </span>
                    <span className="text-xs text-stone-600">{formatDateTime(t.lastCustomerAt)}</span>
                  </span>
                  <span className="mt-1 block text-sm text-stone-600">
                    {supportSystem(t.system)?.label ?? t.system} · {t.customerName}
                    {t.business ? `, ${t.business.name}` : ""}
                  </span>
                  {t.handOverReason && tab === "waiting" && <span className="mt-1 block text-sm font-medium text-amber-800">{t.handOverReason}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <section className="card space-y-3" aria-labelledby="teach">
        <h2 id="teach" className="section-title">
          What the assistant knows
        </h2>
        <p className="text-sm text-stone-600">
          It only tells customers what is written here, and passes everything else to you. Add what customers often ask: prices, opening hours, how you handle something. Don&apos;t write passwords or anything customers may not read.
        </p>
        {SUPPORT_SYSTEMS.filter((s) => s.key !== "other").map((s) => (
          <details key={s.key} className="rounded-lg border border-stone-200">
            <summary className="flex min-h-[44px] cursor-pointer items-center px-4 text-sm font-medium text-ink-900">{s.label}</summary>
            <div className="space-y-4 border-t border-stone-100 p-4">
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-stone-600">{s.notes}</p>
              <SupportForm action={teachAssistant.bind(null, s.key)} submit="Save" pending="Saving…" done="Saved. The assistant uses it from now on." secondary>
                <div>
                  <label className="label" htmlFor={`notes-${s.key}`}>
                    Your own notes for {s.label}
                  </label>
                  <textarea className="input" id={`notes-${s.key}`} name="notes" rows={5} maxLength={MAX_GUIDE} defaultValue={guides.find((g) => g.system === s.key)?.notes ?? ""} />
                </div>
              </SupportForm>
            </div>
          </details>
        ))}
      </section>
    </PlatformFrame>
  );
}
