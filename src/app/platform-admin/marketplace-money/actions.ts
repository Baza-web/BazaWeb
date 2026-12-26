"use server";

import { revalidatePath } from "next/cache";
import { storeDomain } from "@/lib/checkoutStore";
import { asCurrency, roundMoney } from "@/lib/currency";
import { unscopedDb as db } from "@/lib/db";
import { checkPayments, connectStore, connectedKey, settleWrong } from "@/lib/marketCheckout";
import { accountIsRight, askBank, askForDue, bankDidNot, mailTrouble } from "@/lib/marketBank";
import { typedMoney } from "@/lib/marketOrderRules";
import { tellShop } from "@/lib/marketOrders";
import { typedPercent } from "@/lib/marketPayRules";
import { CHECKOUT_WAYS, typedPayWays } from "@/lib/shopPolicies";
import { requirePlatformSuperadmin } from "@/lib/platformAdmin";

type Result = { error?: string };
const PAGE = "/platform-admin/marketplace-money";
const typed = (data: FormData, name: string, most: number) => String(data.get(name) ?? "").trim().slice(0, most);
/** The page itself, and the menu and public pages that say what selling costs. */
const refresh = () => revalidatePath("/", "layout");

export async function saveRates(data: FormData): Promise<Result> {
  await requirePlatformSuperadmin();
  const [commission, commissionPaying, cardRate] = ["commission", "commissionPaying", "cardRate"].map((n) => typedPercent(typed(data, n, 10)));
  if (commission === null || commissionPaying === null || cardRate === null) return { error: "Write each one as a percentage up to 30, for example 3 or 5.5." };
  const rates = { commission, commissionPaying, cardRate };
  await db.marketCheckout.upsert({ where: { id: "main" }, create: { id: "main", ...rates }, update: rates });
  refresh();
  return {};
}

/** Only words: what buyers and shops read. It switches nothing on in Shopify or at a bank. */
export async function saveWays(data: FormData): Promise<Result> {
  await requirePlatformSuperadmin();
  const offered: string[] = CHECKOUT_WAYS.map((w) => w.key);
  const ways = { payWays: typedPayWays(data.getAll("payWay")).filter((k) => offered.includes(k)), planPayWays: typedPayWays(data.getAll("planPayWay")) };
  await db.marketCheckout.upsert({ where: { id: "main" }, create: { id: "main", ...ways }, update: ways });
  refresh();
  return {};
}

export async function saveStore(data: FormData): Promise<Result> {
  await requirePlatformSuperadmin();
  const domain = storeDomain(typed(data, "store", 200));
  if (!domain) return { error: "Write the store's own Shopify address. It ends in .myshopify.com, not the address customers use." };
  const clientId = typed(data, "clientId", 200);
  const before = await connectedKey();
  const clientSecret = typed(data, "clientSecret", 300) || (before?.domain === domain && before.clientId === clientId ? before.clientSecret : "");
  if (!clientId || !clientSecret) return { error: "Fill in both the Client ID and the secret." };
  // A payment page that is still open can only be found again in the store it was made in.
  if (before && before.domain !== domain && (await db.marketOrder.count({ where: { throughUs: true, payDraftId: { not: null }, shopPaidAt: null, refundedAt: null } })) > 0) {
    return { error: "There are orders whose money isn't settled in the store that is connected now. Settle those first, then change the store." };
  }
  const result = await connectStore({ domain, clientId, clientSecret });
  refresh();
  return result;
}

export async function turnCheckout(on: boolean, data: FormData): Promise<Result> {
  const session = await requirePlatformSuperadmin();
  if (on) {
    if (data.get("agreed") !== "on") return { error: "Tick the box first. If Onepay hasn't agreed yet, wait with this." };
    if (!(await connectedKey())) return { error: "Connect your Shopify store first." };
  }
  await db.marketCheckout.updateMany({ where: { id: "main" }, data: on ? { on: true, turnedOnAt: new Date(), turnedOnByEmail: session.email } : { on: false } });
  refresh();
  return {};
}

export async function checkNow(): Promise<Result> {
  await requirePlatformSuperadmin();
  await checkPayments();
  await askForDue(null);
  refresh();
  const now = await db.marketCheckout.findUnique({ where: { id: "main" }, select: { problem: true } });
  return now?.problem ? { error: now.problem } : {};
}

/** Writes down that the shop has its share. It sends nothing: the owner pays by bank. */
export async function shopIsPaid(orderId: string, data: FormData): Promise<Result> {
  await requirePlatformSuperadmin();
  const order = await db.marketOrder.findFirst({ where: { id: orderId, throughUs: true } });
  if (!order) return { error: "That order is no longer here." };
  const amount = typedMoney(typed(data, "amount", 20));
  const how = typed(data, "how", 200);
  if (!amount || amount > (order.payAmount ?? 0)) return { error: "Write the amount you sent, not more than the buyer paid." };
  if (how.length < 3) return { error: "Write how you sent it, for example the bank and the reference number." };
  const { count } = await db.marketOrder.updateMany({
    where: { id: orderId, throughUs: true, status: { in: ["SENT", "RECEIVED"] }, paidAt: { not: null }, refundedAt: null, shopPaidAt: null, OR: [{ problemAt: null }, { problemClosedAt: { not: null } }] },
    data: { shopPaidAt: new Date(), shopPaidAmount: roundMoney(amount, asCurrency(order.payCurrency)), shopPaidHow: how },
  });
  if (count === 0) return { error: "This order has changed in the meantime. Load the page again." };
  await tellShop(order, "We have sent you your money");
  revalidatePath(PAGE);
  return {};
}

/** For a slip: the order goes back to the ones to pay. */
export async function shopIsNotPaid(orderId: string): Promise<Result> {
  await requirePlatformSuperadmin();
  await db.marketOrder.updateMany({ where: { id: orderId, throughUs: true, shopPaidAt: { not: null } }, data: { shopPaidAt: null, shopPaidAmount: null, shopPaidHow: null } });
  revalidatePath(PAGE);
  return {};
}

/** The buyer and the shop agree again: the shop can be paid when its time has come. */
export async function wrongIsSettled(orderId: string): Promise<Result> {
  await requirePlatformSuperadmin();
  await settleWrong(orderId);
  revalidatePath(PAGE);
  return {};
}

/** Days, limits and the bank's address. The e-mails only start by themselves with the box ticked. */
export async function savePaying(data: FormData): Promise<Result> {
  await requirePlatformSuperadmin();
  const whole = (name: string, least: number, most: number) => {
    const n = Number(typed(data, name, 5));
    return Number.isInteger(n) && n >= least && n <= most ? n : null;
  };
  const payDays = whole("payDays", 1, 30);
  const newShopSales = whole("newShopSales", 0, 50);
  if (payDays === null) return { error: "Write the working days as a whole number from 1 to 30." };
  if (newShopSales === null) return { error: "Write the number of sales as a whole number from 0 to 50." };
  const bankEmail = typed(data, "bankEmail", 200).toLowerCase() || null;
  const bankCopyTo = typed(data, "bankCopyTo", 200).toLowerCase() || null;
  for (const address of [bankEmail, bankCopyTo]) if (address && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address)) return { error: `“${address}” isn't an e-mail address.` };
  if (bankEmail && !bankCopyTo) return { error: "Write your own e-mail address too: you get a copy of everything the bank is asked, and its answers." };
  if (bankEmail && bankEmail === bankCopyTo) return { error: "The bank's address and your own can't be the same." };
  const bankAutoUpTo = typedMoney(typed(data, "bankAutoUpTo", 20));
  if (bankAutoUpTo === null) return { error: "Write the highest amount as a number, for example 300000." };
  const bankAuto = data.get("bankAuto") === "on";
  if (bankAuto && !bankEmail) return { error: "Write your bank's e-mail address first." };
  if (bankAuto && mailTrouble()) return { error: mailTrouble()! };
  const paying = { payDays, newShopSales, bankEmail, bankCopyTo, bankFrom: typed(data, "bankFrom", 200) || null, bankAuto, bankAutoUpTo };
  await db.marketCheckout.upsert({ where: { id: "main" }, create: { id: "main", ...paying }, update: paying });
  refresh();
  return {};
}

export async function accountIsTheirs(businessId: string, at: number): Promise<Result> {
  await requirePlatformSuperadmin();
  const result = await accountIsRight(businessId, at);
  if (!result.error) refresh();
  return result;
}

export async function askTheBank(orderId: string): Promise<Result> {
  await requirePlatformSuperadmin();
  const result = await askBank(orderId);
  revalidatePath(PAGE);
  return result;
}

export async function bankDidNotPay(orderId: string): Promise<Result> {
  await requirePlatformSuperadmin();
  await bankDidNot(orderId);
  revalidatePath(PAGE);
  return {};
}
