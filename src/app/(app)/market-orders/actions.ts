"use server";

import { revalidatePath } from "next/cache";
import type { FieldFormResult } from "@/components/FieldForm";
import { logActivity } from "@/lib/activityLog";
import { requireSessionOrRedirect } from "@/lib/auth";
import { db } from "@/lib/db";
import { asCurrency, roundMoney } from "@/lib/currency";
import { NOTE_LENGTH, typedMoney } from "@/lib/marketOrderRules";
import { answerReview } from "@/lib/marketTrust";
import { RETURN_DAYS, RETURN_NOTE_LENGTH, REVIEW_LENGTH } from "@/lib/marketTrustRules";
import { afterCancel, termsFor } from "@/lib/marketCheckout";
import { saveAccount } from "@/lib/marketBank";
import { sellerMove, shopOrder, writeNote, type PayWay, type SellerInput } from "@/lib/marketOrders";
import { accountEnd, typedAccount } from "@/lib/marketPayRules";
import { canRunShop, isShopkeeper, ordersSession, ownOrders } from "@/lib/myShop";
import { canManageIntegrations } from "@/lib/rbac";
import { POLICY_LENGTH, payWayNames, typedPayWays } from "@/lib/shopPolicies";
import { tooMany } from "@/lib/visitorLimit";

/** For what is the whole business's: its promises, its terms, its bank account. */
async function requireOrders() {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session)) throw new Error("Forbidden");
  return session;
}

/** For one order: also whoever runs the shop it was ordered in. Null: it isn't there, or not theirs. */
async function requireOrder(id: string) {
  const session = await ordersSession();
  if (!session) throw new Error("Forbidden");
  return { session, order: await shopOrder(session.businessId, String(id), ownOrders(session)) };
}
const GONE = { error: "This order isn't here any more." };

const words = (formData: FormData, name: string, most: number) => String(formData.get(name) ?? "").trim().slice(0, most);

/** The shop's answer or next step. What may be done when is checked again in src/lib/marketOrders.ts. */
export async function answerOrder(id: string, move: SellerInput["move"], formData: FormData): Promise<FieldFormResult> {
  const { session, order } = await requireOrder(id);
  if (!order) return GONE;
  const keeper = isShopkeeper(session);
  // The money is the business's: whoever runs one of its shops can't say that it came, or give it back.
  if (keeper && (move === "paid" || (move === "cancel" && order.paidAt))) return { error: `Please ask ${session.businessName} to do this.` };
  const currency = asCurrency(order.currency);

  let input: SellerInput;
  if (move === "accept" || move === "counter") {
    const deliveryCost = typedMoney(words(formData, "deliveryCost", 20));
    const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { id: true, plan: true, marketPayInfo: true } });
    const terms = await termsFor(business);
    // What the page said it costs. Nobody agrees to percentages they haven't seen.
    if (String(formData.get("terms") ?? "") !== (terms ? `${terms.commission} ${terms.cardRate}` : "")) return { error: "How buyers pay has just changed on the marketplace. Load this page again to read it." };
    let amount = 0;
    if (move === "counter") {
      amount = roundMoney(typedMoney(words(formData, "amount", 20)) ?? 0, currency);
      if (amount <= 0) return { error: "Write your price as a number, for example 1200.", field: "amount" };
      if (amount === order.amount) return { error: "That is what the buyer offers. Say yes instead.", field: "amount" };
    }
    if (deliveryCost === null) return { error: "Write what delivery costs. Write 0 if it is free.", field: "deliveryCost" };
    let way: PayWay;
    if (terms) {
      way = { commissionRate: terms.commission, cardRate: terms.cardRate };
    } else {
      const payInfo = keeper ? (order.payInfo ?? business.marketPayInfo ?? "") : words(formData, "payInfo", 1000);
      if (keeper && payInfo.length < 10) return { error: `${session.businessName} hasn't written how buyers pay yet. Ask them to answer one order first.` };
      if (payInfo.length < 10) return { error: "Write how the buyer pays you, for example your bank, account name and number.", field: "payInfo" };
      way = { payInfo };
    }
    input = move === "accept" ? { move, deliveryCost: roundMoney(deliveryCost, currency), way } : { move, amount, deliveryCost: roundMoney(deliveryCost, currency), way };
  } else if (move === "decline" || move === "cancel") {
    const reason = words(formData, "reason", 300);
    if (move === "cancel" && !reason) return { error: "Tell the buyer why, in a few words.", field: "reason" };
    input = { move, reason };
  } else if (move === "sent") {
    const how = words(formData, "how", 300);
    // The days until the shop is paid count from here, so there must be a parcel to look up.
    if (order.throughUs && !/(\D*\d){4}/.test(how)) return { error: "Write the courier and the tracking number. Your money follows from the day you send it.", field: "how" };
    input = { move, how };
  } else {
    input = { move: "paid" };
  }

  const { error } = await sellerMove(session.businessId, session.tools, id, input);
  revalidatePath("/market-orders", "layout");
  revalidatePath("/my-shop", "layout");
  if (error) return { error };
  if (move === "cancel" && order.throughUs) await afterCancel(id);
  const did = { accept: "Said yes to", counter: "Named a price for", decline: "Said no to", cancel: "Cancelled", paid: "Marked as paid:", sent: "Marked as sent:" }[input.move];
  await logActivity(session, { action: "MARKET_ORDER_CHANGED", entityType: "MARKET_ORDER", entityId: id, entityLabel: `Order ${order.number}`, summary: `${did} marketplace order ${order.number}, ${order.itemName}` });
}

export async function writeToBuyer(id: string, formData: FormData): Promise<FieldFormResult> {
  const { session, order } = await requireOrder(id);
  if (!order) return GONE;
  const body = String(formData.get("body") ?? "").trim();
  if (!body || body.length > NOTE_LENGTH) return { error: body ? "Please make the message shorter." : "Write your message first.", field: "body" };
  if (tooMany(`shop-note:${session.businessId}`, 200)) return { error: "That's a lot in a short time. Please wait a while and try again." };
  const { error } = await writeNote({ businessId: session.businessId }, id, body);
  if (error) return { error };
  revalidatePath("/market-orders/[id]", "page");
}

/** The shop's answer under a buyer's review. It can be changed; the review can't. */
export async function answerBuyerReview(id: string, formData: FormData): Promise<FieldFormResult> {
  const { session, order } = await requireOrder(id);
  if (!order) return GONE;
  const answer = String(formData.get("answer") ?? "").trim();
  if (!answer || answer.length > REVIEW_LENGTH) return { error: answer ? "Please make it shorter." : "Write your answer first.", field: "answer" };
  if (tooMany(`shop-answer:${session.businessId}`, 60)) return { error: "That's a lot in a short time. Please wait a while and try again." };
  const { error } = await answerReview(session.businessId, id, answer);
  if (error) return { error };
  revalidatePath("/market-orders", "layout");
}

/** What the shop promises about sending a piece back. Orders that are here already keep what they were made with. */
export async function saveReturnRules(formData: FormData): Promise<FieldFormResult> {
  const session = await requireOrders();
  const days = RETURN_DAYS.find((d) => String(d) === formData.get("returnDays"));
  if (days === undefined) return { error: "Choose one.", field: "returnDays" };
  const note = words(formData, "returnNote", RETURN_NOTE_LENGTH);
  await db.business.update({ where: { id: session.businessId }, data: { returnDays: days, returnShopPays: days > 0 && formData.get("returnShopPays") === "on", returnNote: note || null } });
  await logActivity(session, { action: "RETURN_RULES_CHANGED", entityType: "BUSINESS", entityId: session.businessId, entityLabel: "Return rules", summary: `Return rules for marketplace buyers: ${days === 0 ? "no returns" : `${days} days`}` });
  revalidatePath("/market-orders", "layout");
}

/** How the shop is paid, how it sends, and its own terms. Orders that are here already keep what they were made with. */
export async function savePolicies(formData: FormData): Promise<FieldFormResult> {
  const session = await requireOrders();
  // Not asked while buyers pay at the marketplace's own checkout: what was ticked before stays.
  const payWays = formData.has("asksWays") ? typedPayWays(formData.getAll("payWay")) : undefined;
  if (payWays?.length === 0) return { error: "Tick at least one way.", field: "payWay" };
  const text = (name: string) => words(formData, name, POLICY_LENGTH) || null;
  const own = { deliveryPolicy: text("deliveryPolicy"), shopTerms: text("shopTerms") };
  await db.business.update({ where: { id: session.businessId }, data: { payWays, ...own } });
  await logActivity(session, {
    action: "SHOP_POLICIES_CHANGED",
    entityType: "BUSINESS",
    entityId: session.businessId,
    entityLabel: "Shop policies",
    summary: `Policies for marketplace buyers: ${[payWays && `paid by ${payWayNames(payWays).join(", ")}`, own.deliveryPolicy ? "sending written" : "nothing about sending", own.shopTerms ? "terms written" : "no terms"].filter(Boolean).join("; ")}`,
  });
  revalidatePath("/market-orders", "layout");
}

/** Where this shop's money goes. The Owner alone, because whoever can change it could take the money. */
export async function saveBankAccount(formData: FormData): Promise<FieldFormResult> {
  const session = await requireOrders();
  if (!canManageIntegrations(session.roles)) return { error: "Only the Owner can change this." };
  const account = typedAccount((name) => formData.get(name));
  if ("error" in account) return account;
  if (tooMany(`shop-bank:${session.businessId}`, 10)) return { error: "That's a lot of changes in a short time. Please wait a while and try again." };
  const { changed } = await saveAccount(session.businessId, account);
  if (changed) await logActivity(session, { action: "MARKET_ACCOUNT_CHANGED", entityType: "BUSINESS", entityId: session.businessId, entityLabel: "Bank account", summary: `Marketplace money goes to ${accountEnd(account)}` });
  revalidatePath("/market-orders", "layout");
}
