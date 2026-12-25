import "server-only";
import type { MarketCheckout } from "@prisma/client";
import { asCurrency } from "./currency";
import { unscopedDb as db } from "./db";
import { emailConfigured, emailFrom, sendEmail } from "./email";
import { moneyOrders, unsettledMoney, type MoneyOrder } from "./marketCheckout";
import { tellShop } from "./marketOrders";
import { accountEnd, bankIsOpen, payReference, payStage, type PayAccount } from "./marketPayRules";
import { firstBusinessId } from "./platformAdmin";
import { tellPlatformOwner } from "./tellOwner";
import { decryptToken, encryptToken } from "./tokenCrypto";
import { tellOwners } from "./upgrade";
import { escapeHtml, formatMoney } from "./utils";

/**
 * Asking the platform owner's bank, by e-mail, to send a shop its share.
 *
 * Whoever can change a shop's bank account could take its money, so nothing is
 * asked for until the platform owner has said that the account is the shop's
 * own, and every change starts that again. The bank is asked once per order:
 * the order is marked before the e-mail leaves.
 */
const LINK = "/platform-admin/marketplace-money";

/** Null when there is none, or it was locked with another AUTH_SECRET and has to be typed again. */
export function readAccount(stored: string | null): PayAccount | null {
  if (!stored) return null;
  try {
    return JSON.parse(decryptToken(stored)) as PayAccount;
  } catch {
    return null;
  }
}

export async function saveAccount(businessId: string, account: PayAccount): Promise<{ changed: boolean }> {
  const before = await db.business.findUniqueOrThrow({ where: { id: businessId }, select: { name: true, marketPayoutEnc: true } });
  if (JSON.stringify(readAccount(before.marketPayoutEnc)) === JSON.stringify(account)) return { changed: false };
  await db.business.update({ where: { id: businessId }, data: { marketPayoutEnc: encryptToken(JSON.stringify(account)), marketPayoutAt: new Date(), marketPayoutOkAt: null } });
  await Promise.all([
    tellPlatformOwner({ title: "Check a shop's bank account", body: `${before.name} ${before.marketPayoutEnc ? "changed" : "wrote down"} its bank account. Nothing is paid to it until you say it is right.`, link: LINK }),
    tellOwners(businessId, before.marketPayoutEnc ? "Your bank account was changed" : "Your bank account is saved", `Your marketplace money goes to ${accountEnd(account)}, once our team has checked it. If this wasn't you, tell us at once.`, "/market-orders"),
  ]);
  return { changed: true };
}

export async function accountsToCheck() {
  const own = await firstBusinessId();
  return db.business.findMany({
    where: { marketPayoutEnc: { not: null }, marketPayoutOkAt: null, ...(own ? { id: { not: own } } : {}) },
    select: { id: true, name: true, whatsappContactNumber: true, marketPayoutEnc: true, marketPayoutAt: true },
    orderBy: { marketPayoutAt: "asc" },
    take: 100,
  });
}

/** `at`: which version was on the page, so that one that was changed a second ago isn't said to be right. */
export async function accountIsRight(businessId: string, at: number): Promise<{ error?: string }> {
  const { count } = await db.business.updateMany({ where: { id: businessId, marketPayoutAt: new Date(at), marketPayoutOkAt: null }, data: { marketPayoutOkAt: new Date() } });
  return count === 1 ? {} : { error: "This account has just been changed. Load the page again and look at the new one." };
}

/** What still has to be set up on the server before an e-mail can reach a bank. */
export function mailTrouble(): string | null {
  if (!emailConfigured()) return "E-mail isn't set up on the server yet. DEPLOY.md, “Paying on the marketplace”, says how.";
  if (emailFrom().includes("@resend.dev")) return "E-mails still leave from a test address, which reaches nobody else. Set EMAIL_FROM on the server to an address of your own.";
  return null;
}

/** Why the bank can't be asked for this one, or null when it can. */
export function whyNotBank(o: MoneyOrder, c: MarketCheckout | null): string | null {
  const account = readAccount(o.business.marketPayoutEnc);
  if (!account) return "The shop hasn't registered a bank account yet. Ask it to do so under Marketplace orders.";
  if (!o.business.marketPayoutOkAt) return "First check the shop's bank account above.";
  if (o.payProblem) return "Look at the note about this order above first.";
  if (account.abroad) return "This account is outside Sri Lanka. Sending money abroad has its own rules, so arrange it with your bank yourself.";
  if (!o.shopShare || o.shopShare <= 0) return "There is nothing left for the shop after the charges.";
  if (!c?.bankEmail) return "Write your bank's e-mail address below, under How shops are paid, and this page can ask the bank for you.";
  return mailTrouble();
}

function letter(o: MoneyOrder, account: PayAccount, from: string | null) {
  const amount = formatMoney(o.shopShare!, asCurrency(o.payCurrency));
  const reference = payReference(o);
  const rows = [
    ["Reference", reference],
    ["Amount", amount],
    ...(from ? [["From our account", from]] : []),
    ["To (account name)", account.holder],
    ["Bank", account.bank],
    ["Branch", account.branch],
    ["Account number", account.number],
    ["What it is for", `Sale on GemLog Marketplace, order ${o.number}`],
  ];
  const cell = 'style="padding:6px 16px 6px 0;text-align:left;vertical-align:top"';
  return {
    subject: `Payment instruction ${reference}: ${amount}`,
    html: `<p>Hello,</p><p>Please make this payment from our account:</p><table>${rows.map(([k, v]) => `<tr><th ${cell}>${k}</th><td ${cell}>${escapeHtml(v)}</td></tr>`).join("")}</table><p>Please put the reference on the transfer. Each reference is to be paid only once: if you have paid ${reference} already, please don't pay it again.</p><p>If anything is unclear, answer this e-mail before paying.</p>`,
  };
}

/** Sends the e-mail for one order whose time has come. */
export async function askBank(id: string): Promise<{ error?: string }> {
  const [[o], c, own] = await Promise.all([moneyOrders({ id }, 1), db.marketCheckout.findUnique({ where: { id: "main" } }), firstBusinessId()]);
  if (!o || o.businessId === own || payStage(o, o.plan) !== "due") return { error: "This order has changed in the meantime. Load the page again." };
  const reason = whyNotBank(o, c);
  if (reason) return { error: reason };
  const account = readAccount(o.business.marketPayoutEnc)!;
  // Marked first: two presses, or a press and the timer, can't both send it.
  const { count } = await db.marketOrder.updateMany({ where: { id, updatedAt: o.updatedAt, bankAskedAt: null, shopPaidAt: null, refundedAt: null }, data: { bankAskedAt: new Date(), bankAskedTo: accountEnd(account), bankProblem: null } });
  if (count === 0) return { error: "This order has changed in the meantime. Load the page again." };
  const { sent } = await sendEmail({ to: c!.bankEmail!, cc: c!.bankCopyTo ?? undefined, replyTo: c!.bankCopyTo ?? undefined, ...letter(o, account, c!.bankFrom) }).catch(() => ({ sent: false }));
  if (!sent) {
    // Never tried again by itself: it may have left although we were told that it didn't.
    const bankProblem = "The e-mail to the bank didn't go through. Look in your own inbox for the copy first; if it isn't there, ask again.";
    await db.marketOrder.updateMany({ where: { id, shopPaidAt: null }, data: { bankAskedAt: null, bankAskedTo: null, bankProblem } });
    await tellPlatformOwner({ title: "The bank couldn't be asked", body: `Order ${o.number}: ${bankProblem}`, link: LINK });
    return { error: bankProblem };
  }
  await tellShop(o, "Our bank has been asked to send your money");
  return {};
}

/**
 * Asks for everything whose day has come, if the owner has switched that on:
 * only for shops we know, and only up to the amount the owner has set. The rest
 * waits on the page for the owner. The timer keeps to the bank's hours.
 */
export async function askForDue(now: Date | null): Promise<{ asked: number }> {
  const c = await db.marketCheckout.findUnique({ where: { id: "main" } });
  if (!c?.bankAuto || (now && !bankIsOpen(now))) return { asked: 0 };
  let asked = 0;
  for (const o of (await unsettledMoney()).due) {
    if (!goesByItself(o, c)) continue;
    if (!(await askBank(o.id)).error) asked++;
  }
  return { asked };
}

export const goesByItself = (o: MoneyOrder, c: MarketCheckout | null) => !!c?.bankAuto && o.plan.trusted && !o.bankProblem && (o.shopShare ?? 0) <= c.bankAutoUpTo && !whyNotBank(o, c);

/** The bank says it never got it, or refused: the order goes back to the ones to pay. */
export async function bankDidNot(id: string) {
  await db.marketOrder.updateMany({ where: { id, throughUs: true, bankAskedAt: { not: null }, shopPaidAt: null }, data: { bankAskedAt: null, bankAskedTo: null, bankProblem: "The bank didn't pay this the first time. Make sure of that before you ask again." } });
}

