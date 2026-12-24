"use server";

import { z } from "zod";
import { after } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { afterOpened, answerTicket, customerWrote, markSolved, openTicket, ticketFromKey, ticketPath, ticketsToday } from "@/lib/support";
import { MAX_MESSAGE, MAX_SUBJECT, supportSystem } from "@/lib/supportRules";

// In memory, like the sign-in limiter: enough for one server, on top of the
// limits kept in the database (per address, per ticket, and per day).
const HOUR = 60 * 60 * 1000;
const seen = new Map<string, number[]>();
function tooMany(what: string, most: number, within: number) {
  const now = Date.now();
  if (seen.size > 5000) for (const [key, times] of seen) if (times.every((t) => now - t > HOUR)) seen.delete(key);
  const times = (seen.get(what) ?? []).filter((t) => now - t < within);
  times.push(now);
  seen.set(what, times);
  return times.length > most;
}

/** The address nginx saw. Not the first x-forwarded-for entry: a visitor can write that one themselves. */
async function visitor() {
  const h = await headers();
  return h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}

const TICKETS_AN_HOUR = 5;
const TICKETS_A_DAY = 8;
const WAIT = "That's a lot of messages in a short time. Please wait a few minutes, or write more in a question you already asked.";

const ticketSchema = z.object({
  system: z.string().refine((key) => Boolean(supportSystem(key)), "Choose which system it is about."),
  subject: z.string().trim().min(3, "Say in a few words what it is about.").max(MAX_SUBJECT),
  message: z.string().trim().min(10, "Tell us a little more, so we can help.").max(MAX_MESSAGE, `Please keep it under ${MAX_MESSAGE} characters.`),
  name: z.string().trim().min(1, "Tell us your name.").max(80),
  email: z.string().trim().toLowerCase().email("Check your email address.").max(200),
});

export async function askForHelp(formData: FormData): Promise<{ error?: string }> {
  // A box people never see; only programs fill it in.
  if (formData.get("website")) return { error: WAIT };
  const session = await getSession();
  const parsed = ticketSchema.safeParse({
    system: formData.get("system"),
    subject: formData.get("subject"),
    message: formData.get("message"),
    // Signed in: who they are comes from their account, not from the form.
    name: session?.name ?? formData.get("name"),
    email: session?.email ?? formData.get("email"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (tooMany(`ticket:${session?.staffId ?? (await visitor())}`, TICKETS_AN_HOUR, HOUR)) return { error: WAIT };
  if ((await ticketsToday(parsed.data.email)) >= TICKETS_A_DAY) return { error: WAIT };

  const ticket = await openTicket({ ...parsed.data, businessId: session?.businessId, staffId: session?.staffId });
  after(() => afterOpened(ticket.id));
  redirect(ticketPath(ticket.id));
}

export async function writeMore(key: string, formData: FormData): Promise<{ error?: string }> {
  const ticket = await ticketFromKey(key);
  if (!ticket) return { error: "This link doesn't work any more." };
  const body = String(formData.get("message") ?? "").trim();
  if (!body) return { error: "Write your message first." };
  if (body.length > MAX_MESSAGE) return { error: `Please keep it under ${MAX_MESSAGE} characters.` };
  if (tooMany(`message:${ticket.id}`, 10, 10 * 60 * 1000)) return { error: WAIT };
  const result = await customerWrote(ticket.id, body);
  if (result.error) return result;
  after(() => answerTicket(ticket.id));
  revalidatePath("/help/t/[key]", "page");
  return {};
}

export async function solved(key: string) {
  const ticket = await ticketFromKey(key);
  if (!ticket) return;
  await markSolved(ticket.id);
  revalidatePath("/help/t/[key]", "page");
}
