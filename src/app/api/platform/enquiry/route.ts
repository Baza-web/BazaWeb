import { NextRequest, NextResponse, after } from "next/server";
import { z } from "zod";
import { groupEnquiryHeaders, isGroupEnquiryOrigin } from "@/lib/groupEnquiryOrigin";
import { afterOpened, openTicket, ticketPath, ticketsToday } from "@/lib/support";
import { MAX_MESSAGE, TICKETS_AN_HOUR, TICKETS_A_DAY } from "@/lib/supportRules";
import { tooMany, visitor } from "@/lib/visitorLimit";

export const dynamic = "force-dynamic";

/**
 * The message form of the group's own website for partners and buyers
 * (sites/aura). Open to everyone, like /help: what arrives becomes a ticket in
 * the same support desk, always for a person, never for the assistant.
 *
 * GET says the form can be used, so the website shows a plain link to /help
 * instead while this app is being updated. Only exact first-party site origins may read the
 * answers from a browser; nothing about anybody else is ever in them.
 */
const reply = (origin: string | null, body: object, status = 200) =>
  NextResponse.json(body, { status, headers: groupEnquiryHeaders(origin) });

const WANTS = ["Sell a system with you", "Offer it in my country", "Buy a system", "Use a system in my business"] as const;

const enquirySchema = z.object({
  name: z.string().trim().min(1, "Tell us your name.").max(80),
  email: z.string().trim().toLowerCase().email("Check your email address.").max(200),
  want: z.enum(WANTS, "Choose what you want to do."),
  system: z.string().trim().max(40).default(""),
  message: z.string().trim().min(10, "Tell us a little more, so we can help.").max(MAX_MESSAGE, `Please keep it under ${MAX_MESSAGE} characters.`),
});

export function GET(request: NextRequest) {
  return reply(request.headers.get("origin"), { open: true });
}

/** Sent as a plain form, so a browser needs no extra permission request first. */
export async function POST(request: NextRequest) {
  // A browser always says which site a form came from; another site's form is not ours to accept.
  const origin = request.headers.get("origin");
  if (!isGroupEnquiryOrigin(origin)) return reply(origin, { error: "This form only works on our own website." }, 403);
  const respond = (body: object, status = 200) => reply(origin, body, status);
  if (Number(request.headers.get("content-length") ?? 0) > 20_000) return respond({ error: "That message is too long." }, 413);
  const form = await request.formData().catch(() => null);
  if (!form) return respond({ error: "Something went wrong. Please try again." }, 400);
  const WAIT = "That's a lot of messages in a short time. Please wait a while and try again.";
  // A box people never see; only programs fill it in.
  if (form.get("website")) return respond({ error: WAIT }, 429);
  const parsed = enquirySchema.safeParse(Object.fromEntries(["name", "email", "want", "system", "message"].map((k) => [k, form.get(k) ?? undefined])));
  if (!parsed.success) return respond({ error: parsed.error.issues[0].message }, 400);
  const { name, email, want, system, message } = parsed.data;
  if (tooMany(`ticket:${await visitor()}`, TICKETS_AN_HOUR) || (await ticketsToday(email)) >= TICKETS_A_DAY) return respond({ error: WAIT }, 429);

  const ticket = await openTicket({ system: "partners", subject: system ? `${want}: ${system}` : want, message, name, email });
  after(() => afterOpened(ticket.id));
  return respond({ sent: true, page: ticketPath(ticket.id) });
}
