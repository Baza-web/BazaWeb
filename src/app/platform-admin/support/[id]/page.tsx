import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSessionOrRedirect } from "@/lib/auth";
import { emailConfigured } from "@/lib/email";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { SubmitButton } from "@/components/SubmitButton";
import { Conversation } from "@/components/support/Conversation";
import { KeepFresh } from "@/components/support/KeepFresh";
import { SupportForm } from "@/components/support/SupportForm";
import { supportTicketForOwner } from "@/lib/support";
import { MAX_MESSAGE, supportSystem } from "@/lib/supportRules";
import { NoAccess, PlatformFrame } from "../../PlatformFrame";
import { closeTicket, replyToCustomer } from "../actions";

export const metadata = { title: "Customer question" };

const STATUS = { NEW: "The assistant is answering", ANSWERED: "Answered, waiting for the customer", NEEDS_PERSON: "Needs you", RESOLVED: "Solved" };

export default async function OwnerTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSessionOrRedirect();
  if (!(await isPlatformSuperadmin(session))) return <NoAccess />;
  const ticket = await supportTicketForOwner(id);
  if (!ticket) notFound();

  return (
    <PlatformFrame title="Platform Admin: customer support">
      <KeepFresh seconds={30} />
      <div>
        <Link href="/platform-admin/support" className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 hover:underline">
          All questions
        </Link>
        <h1 className="page-title [overflow-wrap:anywhere]">
          {ticket.number}. {ticket.subject}
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          {supportSystem(ticket.system)?.label ?? ticket.system} · {ticket.customerName} ·{" "}
          <a href={`mailto:${ticket.customerEmail}`} className="underline [overflow-wrap:anywhere]">
            {ticket.customerEmail}
          </a>
        </p>
        <p className="mt-1 text-sm text-stone-600">
          {ticket.business
            ? `Was signed in at ${ticket.business.name}${ticket.staff ? ` as ${ticket.staff.name}` : ""}.`
            : "Was not signed in, so check who they are before you change anything for them."}
        </p>
        <p className="mt-2 text-sm font-medium text-ink-900">
          {STATUS[ticket.status]}
          {ticket.handOverReason ? `: ${ticket.handOverReason}` : ""}
        </p>
      </div>
      <div className="card">
        <Conversation messages={ticket.messages} side="owner" customerName={ticket.customerName} />
      </div>
      <div className="card">
        <SupportForm action={replyToCustomer.bind(null, ticket.id)} submit="Send answer" pending="Sending…">
          <div>
            <label className="label" htmlFor="answer">
              Your answer
            </label>
            <textarea className="input" id="answer" name="message" required rows={5} maxLength={MAX_MESSAGE} aria-describedby="answer-note" />
            <p id="answer-note" className="mt-1 text-xs text-stone-600">
              The customer reads it on their private page
              {emailConfigured() ? ", and gets an email that there is an answer." : ". Email is not set up on the server, so they see it when they open the page again."}
            </p>
          </div>
        </SupportForm>
      </div>
      {ticket.status !== "RESOLVED" && (
        <form action={closeTicket.bind(null, ticket.id)}>
          <SubmitButton pending="Saving…" className="btn-secondary min-h-[44px]">
            Mark as solved
          </SubmitButton>
        </form>
      )}
    </PlatformFrame>
  );
}
