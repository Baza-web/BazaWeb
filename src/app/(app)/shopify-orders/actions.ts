"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FieldFormResult } from "@/components/FieldForm";
import { requireSessionOrRedirect } from "@/lib/auth";
import { storeDomain } from "@/lib/checkoutStore";
import { db } from "@/lib/db";
import { canConnectShopify } from "@/lib/rbac";
import { moneyState } from "@/lib/shopifyOrderRules";
import { connectOrders, DAYS_BACK, disconnectOrders, linkOf, maySeeOrders, readStore, savedKey, waitingOrders } from "@/lib/shopifyOrders";

type Result = { error?: string };
const PAGE = "/shopify-orders";
const refresh = () => revalidatePath("/", "layout"); // the number in the menu too

async function seller() {
  const session = await requireSessionOrRedirect();
  if (!maySeeOrders(session, await linkOf(session.businessId))) throw new Error("Forbidden");
  return session;
}

async function connector() {
  const session = await requireSessionOrRedirect();
  if (!canConnectShopify(session.roles)) throw new Error("Forbidden");
  return session;
}

export async function checkNow(): Promise<Result> {
  const session = await seller();
  const result = await readStore(session.businessId, { byHand: true });
  refresh();
  return result.ok ? {} : { error: result.problem };
}

/** It needs no invoice from here: somebody has typed it in already, or it is no sale. */
export async function putAside(id: string): Promise<Result> {
  const session = await seller();
  const { count } = await db.shopifyOrder.updateMany({ where: { ...waitingOrders(session.businessId), id }, data: { dismissedAt: new Date(), dismissedById: session.staffId } });
  refresh();
  return count === 1 ? {} : { error: "Somebody has just dealt with this order." };
}

export async function bringBack(id: string): Promise<Result> {
  await seller();
  await db.shopifyOrder.updateMany({ where: { id, saleId: null }, data: { dismissedAt: null, dismissedById: null } });
  refresh();
  return {};
}

/** Its money changed after the invoice, and somebody has put the invoice right. `seen` = what they were shown. */
export async function changeSeen(id: string, seen: string): Promise<Result> {
  await seller();
  const order = await db.shopifyOrder.findFirst({ where: { id, saleId: { not: null } } });
  if (order && moneyState(order) !== seen) {
    refresh();
    return { error: "It has just changed again. Look at it once more." };
  }
  if (order) await db.shopifyOrder.updateMany({ where: { id }, data: { okState: seen } });
  refresh();
  return {};
}

const typed = (data: FormData, name: string, most: number) => String(data.get(name) ?? "").trim().slice(0, most);

export async function saveConnection(data: FormData): Promise<FieldFormResult> {
  const session = await connector();
  const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { practiceFilledAt: true } });
  if (business.practiceFilledAt) return { error: "This is a practice account. Connect your store in your real one." };
  const domain = storeDomain(typed(data, "store", 200));
  if (!domain) return { error: "Write the store's own Shopify address. It ends in .myshopify.com, not the address customers use.", field: "store" };
  const clientId = typed(data, "clientId", 200);
  if (!clientId) return { error: "Paste the Client ID.", field: "clientId" };
  const before = await savedKey(session.businessId);
  const clientSecret = typed(data, "clientSecret", 300) || (before?.domain === domain && before.clientId === clientId ? before.clientSecret : "");
  if (!clientSecret) return { error: "Paste the secret.", field: "clientSecret" };
  const branch = await db.branch.findFirst({ where: { id: typed(data, "branchId", 60) }, select: { id: true } });
  if (!branch) return { error: "Choose the branch.", field: "branchId" };
  const day = typed(data, "startDay", 10);
  const startAt = new Date(`${day}T00:00:00+05:30`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(startAt.getTime())) return { error: "Choose the first day.", field: "startDay" };
  if (startAt.getTime() > Date.now() + 86_400_000) return { error: "This day hasn't come yet.", field: "startDay" };
  if (startAt.getTime() < Date.now() - (DAYS_BACK + 1) * 86_400_000) return { error: `Shopify gives orders of the last ${DAYS_BACK} days only. Choose a later day.`, field: "startDay" };
  const result = await connectOrders(session.businessId, { domain, clientId, clientSecret }, { branchId: branch.id, startAt });
  if (result.error) return { error: result.error };
  await readStore(session.businessId, { byHand: true });
  refresh();
  redirect(PAGE);
}

export async function disconnect(): Promise<Result> {
  const session = await connector();
  await disconnectOrders(session.businessId);
  refresh();
  redirect(`${PAGE}/connect`);
}
