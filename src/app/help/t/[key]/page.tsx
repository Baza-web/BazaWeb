import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/SubmitButton";
import { Conversation } from "@/components/support/Conversation";
import { KeepFresh } from "@/components/support/KeepFresh";
import { SupportForm } from "@/components/support/SupportForm";
import { ticketFromKey } from "@/lib/support";
import { CUSTOMER_STATUS, MAX_MESSAGE, supportSystem } from "@/lib/supportRules";
import { solved, writeMore } from "../../actions";
import { HelpFrame } from "../../HelpFrame";

// The address is the key to the conversation: not for search engines, and not passed on to other sites.
export const metadata = { title: "Your question", robots: { index: false, follow: false }, referrer: "no-referrer" as const };
export const dynamic = "force-dynamic";

const NOTE = {
  NEW: "The assistant is reading your question. The answer appears here by itself, usually within a minute.",
  ANSWERED: "Did this help? If not, write below and it goes on from here.",
  NEEDS_PERSON: "A person from our team will answer here. You can close this page and come back to it later.",
  RESOLVED: "This question is solved. Writing below opens it again.",
};

export default async function TicketPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const ticket = await ticketFromKey(key);
  if (!ticket) notFound();

  return (
    <HelpFrame>
      <KeepFresh seconds={ticket.status === "NEW" ? 4 : 30} />
      <div className="card space-y-5">
        <div>
          <p className="text-xs text-stone-600">
            Question {ticket.number} · {supportSystem(ticket.system)?.label ?? ticket.system}
          </p>
          <h1 className="page-title mt-1 [overflow-wrap:anywhere]">{ticket.subject}</h1>
          <p role="status" className="mt-2 text-sm text-stone-600">
            <span className="font-medium text-ink-900">{CUSTOMER_STATUS[ticket.status]}.</span> {NOTE[ticket.status]}
          </p>
        </div>
        <Conversation messages={ticket.messages} side="customer" customerName={ticket.customerName} />
        {ticket.status === "ANSWERED" && (
          <form action={solved.bind(null, key)}>
            <SubmitButton pending="Saving…" className="btn-secondary min-h-[44px]">
              Yes, it&apos;s solved
            </SubmitButton>
          </form>
        )}
        <div className="border-t border-stone-100 pt-5">
          <SupportForm action={writeMore.bind(null, key)} submit="Send" pending="Sending…" secondary={ticket.status === "RESOLVED"}>
            <div>
              <label className="label" htmlFor="more">
                Write more
              </label>
              <textarea className="input" id="more" name="message" required rows={4} maxLength={MAX_MESSAGE} />
            </div>
          </SupportForm>
        </div>
        <p className="text-xs text-stone-600">
          This page is private. Save its address to come back, and don&apos;t share it: anyone who has it can read the conversation.
        </p>
      </div>
      <p className="mt-6 text-center text-sm">
        <Link href="/help" className="inline-flex min-h-[44px] items-center text-[15px] font-medium underline underline-offset-4 hover:no-underline">
          Ask something else
        </Link>
      </p>
    </HelpFrame>
  );
}
