import "server-only";
import crypto from "crypto";
import type { SupportTicket } from "@prisma/client";
import { aiConfigured, supportAnswer } from "./ai";
import { unscopedDb as db } from "./db";
import { emailConfigured, sendEmail } from "./email";
import { platformSuperadminStaffIds } from "./platformAdmin";
import { sendWebPush } from "./push";
import {
  CLOSE_AFTER_DAYS,
  MAX_ANSWERS_A_DAY,
  MAX_ASSISTANT_ANSWERS,
  MAX_CUSTOMER_MESSAGES,
  MAX_FAILED_TRIES,
  REMIND_AFTER_HOURS,
  needsPersonFor,
  readAnswer,
  supportPrompt,
  supportSystem,
} from "./supportRules";

/**
 * The help desk for all of the group's systems. A customer writes on /help
 * (signed in or not) and follows the ticket by its own private link. The
 * assistant answers at once, day and night; what it may not or can't settle
 * goes to the platform owner, who answers from /platform-admin/support. The
 * cron route support-desk picks up whatever was left behind.
 *
 * Everything here uses the unscoped client: tickets belong to the platform
 * owner, and the person asking may be signed in to any business or none. So
 * the two callers check access first: the customer pages with ticketFromKey,
 * the owner's pages with isPlatformSuperadmin.
 */

const HOUR = 60 * 60 * 1000;

// --- The customer's private link -------------------------------------------

function signature(ticketId: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET environment variable is not set");
  return crypto.createHmac("sha256", secret).update(`support-ticket:${ticketId}`).digest("base64url").slice(0, 32);
}

export const ticketPath = (ticketId: string) => `/help/t/${ticketId}.${signature(ticketId)}`;

/** The ticket a private link opens, or null. The link is the only thing that proves whose ticket it is. */
export async function ticketFromKey(key: string) {
  const [id, given] = key.split(".");
  if (!id || !given) return null;
  const expected = Buffer.from(signature(id));
  const actual = Buffer.from(given);
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  return db.supportTicket.findUnique({ where: { id }, include: { messages: { orderBy: { createdAt: "asc" } } } });
}

// --- Telling people ----------------------------------------------------------

/** The bell and the phone of the platform owner. Never throws: a ticket is saved whether or not this works. */
async function tellOwner(ticket: Pick<SupportTicket, "id" | "number" | "system" | "subject">, title: string, body: string) {
  try {
    const link = `/platform-admin/support/${ticket.id}`;
    for (const staffId of await platformSuperadminStaffIds()) {
      const staff = await db.staff.findUnique({ where: { id: staffId }, select: { businessId: true, pushSubscriptions: true } });
      if (!staff) continue;
      await db.notification.create({ data: { staffId, businessId: staff.businessId, type: "SYSTEM", title, body, link } });
      await Promise.all(staff.pushSubscriptions.map((sub) => sendWebPush(sub, { title, body, link })));
    }
  } catch (err) {
    console.error(`Support ticket ${ticket.number}: the owner could not be told`, err);
  }
}

/**
 * Only fixed words and the private link: nothing a stranger typed on /help is
 * ever mailed to an address they typed. Sent only when the app knows its own
 * public address, never one taken from the request.
 */
async function mailCustomer(ticket: SupportTicket, what: "opened" | "answered") {
  const base = process.env.NEXT_PUBLIC_APP_URL;
  if (!base || !emailConfigured()) return;
  const url = new URL(ticketPath(ticket.id), base).toString();
  const line = what === "opened" ? "We have your question. You can read the answer, and write more, on your private page:" : "A person from our team answered your question. Read it on your private page:";
  await sendEmail({
    to: ticket.customerEmail,
    subject: `Your help request number ${ticket.number}`,
    html: `<p>Hello,</p><p>${line}</p><p><a href="${url}">${url}</a></p><p>Anyone with this link can read the conversation, so keep it to yourself. If you didn't ask us anything, you can ignore this email.</p>`,
  }).catch((err) => console.error(`Support ticket ${ticket.number}: e-mail failed`, err));
}

// --- The conversation --------------------------------------------------------

export async function openTicket(data: { system: string; subject: string; message: string; name: string; email: string; businessId?: string; staffId?: string }) {
  const ticket = await db.supportTicket.create({
    data: {
      system: data.system,
      subject: data.subject,
      customerName: data.name,
      customerEmail: data.email,
      businessId: data.businessId,
      staffId: data.staffId,
      messages: { create: { author: "CUSTOMER", body: data.message } },
    },
  });
  return ticket;
}

/** What happens after the customer has been shown their page: the first answer, and the e-mail with the link. */
export async function afterOpened(ticketId: string) {
  const ticket = await db.supportTicket.findUnique({ where: { id: ticketId } });
  if (!ticket) return;
  await Promise.all([answerTicket(ticketId), mailCustomer(ticket, "opened")]);
}

export async function customerWrote(ticketId: string, body: string): Promise<{ error?: string }> {
  const written = await db.supportMessage.count({ where: { ticketId, author: "CUSTOMER" } });
  if (written >= MAX_CUSTOMER_MESSAGES) return { error: "This conversation is very long. Please start a new one, and mention its number." };
  const withPerson = (await db.supportMessage.count({ where: { ticketId, author: "OWNER" } })) > 0;
  const before = await db.supportTicket.findUniqueOrThrow({ where: { id: ticketId } });
  // Once a person has taken it, it stays with them.
  const status = withPerson || before.status === "NEEDS_PERSON" ? "NEEDS_PERSON" : "NEW";
  const ticket = await db.supportTicket.update({
    where: { id: ticketId },
    data: {
      status,
      handOverReason: status === "NEEDS_PERSON" ? (before.handOverReason ?? "The customer wrote again") : null,
      lastCustomerAt: new Date(),
      resolvedAt: null,
      remindedAt: null,
      failedTries: 0,
      claimedAt: null,
      messages: { create: { author: "CUSTOMER", body } },
    },
  });
  // Told once while it waits, not at every message.
  if (status === "NEEDS_PERSON" && before.status !== "NEEDS_PERSON") {
    await tellOwner(ticket, `Support ${ticket.number}: the customer wrote again`, ticket.subject);
  }
  return {};
}

async function handOver(ticket: SupportTicket, reason: string, reply: string) {
  // Only if it is still waiting for this answer: the customer may have closed it, or the owner may have stepped in.
  const { count } = await db.supportTicket.updateMany({
    where: { id: ticket.id, status: "NEW", claimedAt: ticket.claimedAt },
    data: { status: "NEEDS_PERSON", handOverReason: reason, claimedAt: null },
  });
  if (count === 0) return;
  await db.supportMessage.create({ data: { ticketId: ticket.id, author: "ASSISTANT", body: reply } });
  await tellOwner(ticket, `Support ${ticket.number} needs you: ${reason}`, `${supportSystem(ticket.system)?.label ?? ticket.system}: ${ticket.subject}`);
}

const WITH_THE_TEAM = "Thank you for writing. This one needs a person, so I have passed it to our team with everything you wrote. The answer will appear on this page.";

/** The assistant's turn. Safe to call twice: only one call gets the ticket. */
export async function answerTicket(ticketId: string): Promise<void> {
  const claimedAt = new Date();
  const { count } = await db.supportTicket.updateMany({
    where: { id: ticketId, status: "NEW", OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(claimedAt.getTime() - 2 * 60 * 1000) } }] },
    data: { claimedAt },
  });
  if (count === 0) return;
  const ticket = await db.supportTicket.findUniqueOrThrow({ where: { id: ticketId }, include: { messages: { orderBy: { createdAt: "asc" } } } });
  const system = supportSystem(ticket.system);

  const theirs = ticket.messages.filter((m) => m.author === "CUSTOMER");
  const rule = needsPersonFor([ticket.subject, theirs.at(-1)?.body ?? ""].join("\n"));
  if (rule) return handOver(ticket, rule, WITH_THE_TEAM);
  if (system?.person) return handOver(ticket, system.person, WITH_THE_TEAM);
  if (!aiConfigured() || !system) return handOver(ticket, "The assistant is not switched on", WITH_THE_TEAM);
  if (ticket.messages.filter((m) => m.author === "ASSISTANT").length >= MAX_ASSISTANT_ANSWERS) return handOver(ticket, "Long conversation, still not solved", WITH_THE_TEAM);
  const today = await db.supportMessage.count({ where: { author: "ASSISTANT", createdAt: { gt: new Date(Date.now() - 24 * HOUR) } } });
  if (today >= MAX_ANSWERS_A_DAY) return handOver(ticket, "The assistant's limit for today is reached", WITH_THE_TEAM);

  let answer = null;
  try {
    const guide = await db.supportGuide.findUnique({ where: { system: system.key } });
    const raw = await supportAnswer(supportPrompt(system, guide?.notes ?? null, ticket.subject, ticket.messages));
    answer = raw ? readAnswer(raw) : null;
  } catch (err) {
    console.error(`Support ticket ${ticket.number}: the assistant failed`, err instanceof Error ? err.message : err);
  }
  if (!answer) {
    if (ticket.failedTries + 1 >= MAX_FAILED_TRIES) return handOver(ticket, "The assistant could not answer", WITH_THE_TEAM);
    await db.supportTicket.updateMany({ where: { id: ticket.id, status: "NEW", claimedAt }, data: { failedTries: { increment: 1 }, claimedAt: null } });
    return;
  }
  if (answer.handOver) return handOver(ticket, answer.reason ?? "The assistant wasn't sure", answer.reply);

  // A message that came in while the assistant was writing reset claimedAt: that one gets its own answer.
  const done = await db.supportTicket.updateMany({ where: { id: ticket.id, status: "NEW", claimedAt }, data: { status: "ANSWERED", claimedAt: null, failedTries: 0 } });
  if (done.count === 0) return;
  await db.supportMessage.create({ data: { ticketId: ticket.id, author: "ASSISTANT", body: answer.reply } });
}

export async function markSolved(ticketId: string) {
  await db.supportTicket.update({ where: { id: ticketId }, data: { status: "RESOLVED", resolvedAt: new Date(), claimedAt: null } });
}

// --- The owner's side (callers have checked isPlatformSuperadmin) --------------

export async function ownerReplied(ticketId: string, body: string) {
  const ticket = await db.supportTicket.update({
    where: { id: ticketId },
    data: { status: "ANSWERED", handOverReason: null, claimedAt: null, resolvedAt: null, messages: { create: { author: "OWNER", body } } },
  });
  await mailCustomer(ticket, "answered");
}

export async function supportInbox(filter: "waiting" | "open" | "solved") {
  const status = filter === "waiting" ? (["NEEDS_PERSON"] as const) : filter === "open" ? (["NEW", "ANSWERED"] as const) : (["RESOLVED"] as const);
  const week = new Date(Date.now() - 7 * 24 * HOUR);
  const [tickets, waiting, open, solvedWeek, solvedByAssistant] = await Promise.all([
    db.supportTicket.findMany({ where: { status: { in: [...status] } }, orderBy: { lastCustomerAt: filter === "waiting" ? "asc" : "desc" }, take: 100, include: { business: { select: { name: true } } } }),
    db.supportTicket.count({ where: { status: "NEEDS_PERSON" } }),
    db.supportTicket.count({ where: { status: { in: ["NEW", "ANSWERED"] } } }),
    db.supportTicket.count({ where: { resolvedAt: { gt: week } } }),
    db.supportTicket.count({ where: { resolvedAt: { gt: week }, messages: { none: { author: "OWNER" } } } }),
  ]);
  return { tickets, waiting, open, solvedWeek, solvedByAssistant };
}

export const supportTicketForOwner = (id: string) =>
  db.supportTicket.findUnique({ where: { id }, include: { messages: { orderBy: { createdAt: "asc" } }, business: { select: { name: true } }, staff: { select: { name: true, role: true } } } });

export const supportGuides = () => db.supportGuide.findMany();
export async function saveSupportGuide(system: string, notes: string) {
  if (!notes) await db.supportGuide.deleteMany({ where: { system } });
  else await db.supportGuide.upsert({ where: { system }, create: { system, notes }, update: { notes } });
}

/** The questions someone asked while signed in. */
export const myTickets = (staffId: string) => db.supportTicket.findMany({ where: { staffId }, orderBy: { createdAt: "desc" }, take: 20 });

/** How many tickets one address opened in the last day. */
export const ticketsToday = (email: string) => db.supportTicket.count({ where: { customerEmail: email, createdAt: { gt: new Date(Date.now() - 24 * HOUR) } } });

/** Every few minutes: answers left behind, reminders for the owner, and quiet tickets closed. */
export async function sweepSupport() {
  const now = Date.now();
  const left = await db.supportTicket.findMany({ where: { status: "NEW", lastCustomerAt: { lt: new Date(now - 60 * 1000) } }, orderBy: { lastCustomerAt: "asc" }, take: 20, select: { id: true } });
  for (const { id } of left) await answerTicket(id);

  // One reminder a day for each ticket that keeps waiting.
  const waiting = await db.supportTicket.findMany({
    where: { status: "NEEDS_PERSON", lastCustomerAt: { lt: new Date(now - REMIND_AFTER_HOURS * HOUR) }, OR: [{ remindedAt: null }, { remindedAt: { lt: new Date(now - 24 * HOUR) } }] },
    take: 50,
  });
  for (const ticket of waiting) {
    const { count } = await db.supportTicket.updateMany({ where: { id: ticket.id, remindedAt: ticket.remindedAt }, data: { remindedAt: new Date() } });
    if (count) await tellOwner(ticket, `Support ${ticket.number} is still waiting for you`, ticket.subject);
  }

  const closed = await db.supportTicket.updateMany({ where: { status: "ANSWERED", updatedAt: { lt: new Date(now - CLOSE_AFTER_DAYS * 24 * HOUR) } }, data: { status: "RESOLVED", resolvedAt: new Date() } });
  return { answered: left.length, reminded: waiting.length, closed: closed.count };
}
