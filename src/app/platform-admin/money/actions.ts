"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { addFee, cancelPayment, editFee, recordPayment, removeFee, setEnded } from "@/lib/clientMoney";
import { isEvery, METHODS, readDay, today } from "@/lib/clientMoneyMath";
import { asCurrency, isCurrencyCode, roundMoney, type CurrencyCode } from "@/lib/currency";
import { requirePlatformSuperadmin } from "@/lib/platformAdmin";

type Result = { error?: string };
const refresh = (result: Result) => {
  revalidatePath("/platform-admin", "layout");
  return result;
};

/** "12,500.00" and "12500" are the same amount; null when it isn't one. */
function readAmount(value: unknown, currency: CurrencyCode): number | null {
  const typed = String(value ?? "").replace(/[,\s]/g, "");
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(typed)) return null;
  return roundMoney(Number(typed), currency) || null;
}
const BAD_AMOUNT = "Write the amount as a number above zero, for example 12500.";
const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

export async function saveNewFee(clientId: string, data: FormData): Promise<Result> {
  const { email } = await requirePlatformSuperadmin();
  const what = text(data, "what").slice(0, 120);
  if (!what) return { error: "Write what they pay for." };
  const currency = data.get("currency");
  if (!isCurrencyCode(currency)) return { error: "Choose the currency." };
  const amount = readAmount(data.get("amount"), currency);
  if (!amount) return { error: BAD_AMOUNT };
  const every = data.get("every");
  if (!isEvery(every)) return { error: "Choose how often they pay." };
  const firstDueOn = readDay(data.get("firstDueOn"));
  if (!firstDueOn) return { error: "Choose the day the first payment is due." };
  return refresh(await addFee(clientId, { what, amount, currency, every, firstDueOn }, email));
}

export async function saveFee(feeId: string, currency: string, data: FormData): Promise<Result> {
  await requirePlatformSuperadmin();
  const what = text(data, "what").slice(0, 120);
  if (!what) return { error: "Write what they pay for." };
  const amount = readAmount(data.get("amount"), asCurrency(currency));
  if (!amount) return { error: BAD_AMOUNT };
  if (!data.has("firstDueOn")) return refresh(await editFee(feeId, { what, amount }));
  const firstDueOn = readDay(data.get("firstDueOn"));
  const every = data.get("every");
  if (!firstDueOn || !isEvery(every)) return { error: "Choose how often they pay and the day of the first payment." };
  return refresh(await editFee(feeId, { what, amount, every, firstDueOn }));
}

export async function endFee(feeId: string, ended: boolean): Promise<Result> {
  await requirePlatformSuperadmin();
  return refresh(await setEnded(feeId, ended));
}

export async function deleteFee(feeId: string): Promise<Result> {
  await requirePlatformSuperadmin();
  return refresh(await removeFee(feeId));
}

export async function savePayment(feeId: string, currency: string, paidBefore: number, data: FormData): Promise<Result> {
  const { email } = await requirePlatformSuperadmin();
  const amount = readAmount(data.get("amount"), asCurrency(currency));
  if (!amount) return { error: BAD_AMOUNT };
  const receivedOn = readDay(data.get("receivedOn"));
  if (!receivedOn) return { error: "Choose the day it arrived." };
  if (receivedOn > today()) return { error: "The day it arrived can't be in the future." };
  const periods = z.coerce.number().int().min(1).max(24).safeParse(data.get("periods") ?? 1);
  if (!periods.success) return { error: "Choose how much time it pays for." };
  const method = z.enum(METHODS).safeParse(data.get("method"));
  if (!method.success) return { error: "Choose how it was paid." };
  return refresh(await recordPayment(feeId, z.number().int().min(0).parse(paidBefore), { amount, receivedOn, periods: periods.data, method: method.data, note: text(data, "note").slice(0, 200) || null }, email));
}

export async function undoPayment(feeId: string, paymentId: string, data: FormData): Promise<Result> {
  const { email } = await requirePlatformSuperadmin();
  const reason = text(data, "reason").slice(0, 200);
  if (!reason) return { error: "Write why, so you still know next year." };
  return refresh(await cancelPayment(feeId, paymentId, reason, email));
}
