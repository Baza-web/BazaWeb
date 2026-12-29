"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { FieldFormResult } from "@/components/FieldForm";
import { getSession } from "@/lib/auth";
import { buyerForNewPassword, buyerWithPassword, getBuyer, hashBuyerPassword, newPasswordKey, safeNext, signInBuyer, signOutBuyer } from "@/lib/buyer";
import { priceSeen } from "@/lib/choices";
import { roundMoney } from "@/lib/currency";
import { unscopedDb } from "@/lib/db";
import { emailConfigured, sendEmail } from "@/lib/email";
import { marketUrl } from "@/lib/externalApp";
import { orderedLettering } from "@/lib/lettering";
import { NOTE_LENGTH, typedMoney, type BuyerMove } from "@/lib/marketOrderRules";
import { afterCancel, payPageFor, reportWrong } from "@/lib/marketCheckout";
import { buyerMove, placeOrder, tellShop, writeNote } from "@/lib/marketOrders";
import { saveReview } from "@/lib/marketTrust";
import { REVIEW_LENGTH } from "@/lib/marketTrustRules";
import { FINISHES } from "@/lib/plating";
import { ringSizeWords } from "@/lib/ringSizes";
import { shopPromise } from "@/lib/shopPolicies";
import { assertStrongOwnerPassword } from "@/lib/provisioning";
import { paidInStore, storeCheckout } from "@/lib/shopifyBuy";
import { stillInShopify } from "@/lib/shopifyShelf";
import { isMarketplaceHost, publicItem } from "@/lib/storefront";
import { formatMoney } from "@/lib/utils";
import { tooMany, visitor } from "@/lib/visitorLimit";
import { WHATSAPP_HELP, whatsAppDigits } from "@/lib/whatsappNumber";

const WAIT = "That's a lot in a short time. Please wait a while and try again.";
const QUARTER = 15 * 60 * 1000;

const emailBox = z.string().trim().toLowerCase().email("Check your email address.").max(200);
const deliverySchema = z.object({
  name: z.string().trim().min(2, "Write your name.").max(80),
  phone: z.string().max(40).transform((typed, ctx) => whatsAppDigits(typed) ?? (ctx.addIssue({ code: "custom", message: `That number isn't complete. ${WHATSAPP_HELP}` }), z.NEVER)),
  country: z.string().trim().min(2, "Write the country it goes to.").max(60),
  address: z.string().trim().min(8, "Write the full address, with the town and the postcode.").max(400),
  words: z.string().trim().max(NOTE_LENGTH, "Please make the message shorter."),
});
const typed = (formData: FormData, names: string[]) => Object.fromEntries(names.map((k) => [k, String(formData.get(k) ?? "")]));
const firstProblem = (error: z.ZodError) => ({ error: error.issues[0].message, field: String(error.issues[0].path[0]) });

/** The last step of buying: the order or the offer, and with the first one the buyer's account. */
export async function sendOrder(itemId: string, asOffer: boolean, formData: FormData): Promise<FieldFormResult> {
  if (!(await isMarketplaceHost())) return { error: "Pieces are ordered on the marketplace." };
  // A box people never see; only programs fill it in.
  if (formData.get("website")) return { error: WAIT };
  const [found, buyer, staff] = await Promise.all([publicItem({ id: itemId }), getBuyer(), getSession()]);
  if (!found || !found.takesOrders) return { error: "This piece isn't for sale any more. You have not ordered anything." };
  if (staff?.businessId === found.businessId) return { error: "This piece is from your own shop." };

  // The metal or size is part of what is ordered: its name and its price go into the order.
  const choice = found.choices.find((c) => c.name === formData.get("choice"));
  if (found.choices.length > 0 && !choice) return { error: "Choose which one you would like.", field: "choice" };
  const finish = choice && found.finishes?.[found.choices.indexOf(choice)];
  const item = choice ? { ...found, name: `${found.name}, ${finish ? FINISHES[finish].words : choice.name}`, price: choice.price } : found;

  let offer: number | null = null;
  if (asOffer) {
    offer = typedMoney(String(formData.get("offer") ?? ""));
    if (!offer) return { error: "Write your offer as a number, for example 950.", field: "offer" };
    offer = roundMoney(offer, item.currency);
    if (item.price && offer >= item.price.amount) return { error: `That is the full price or more. You can buy it for ${formatMoney(item.price.amount, item.price.currency)} without an offer.`, field: "offer" };
  } else if (!item.price) {
    return { error: "This piece has no price shown. Make an offer instead." };
  } else if (formData.get("seen") !== priceSeen(found.price!, found.choices)) {
    return { error: `The shop has just changed the price to ${formatMoney(item.price.amount, item.price.currency)}. Load this page again to order at the new price.` };
  }

  if (formData.get("promise") !== shopPromise(item.business)) return { error: "The shop has just changed its policies. Load this page again to read them." };

  const delivery = deliverySchema.safeParse(typed(formData, ["name", "phone", "country", "address", "words"]));
  if (!delivery.success) return firstProblem(delivery.error);
  const { words, ...to } = delivery.data;

  let who: Parameters<typeof placeOrder>[4];
  if (buyer) {
    who = buyer;
  } else {
    const email = emailBox.safeParse(String(formData.get("email") ?? ""));
    if (!email.success) return { error: email.error.issues[0].message, field: "email" };
    const password = String(formData.get("password") ?? "").slice(0, 200);
    try {
      assertStrongOwnerPassword(password);
    } catch (err) {
      return { error: (err as Error).message, field: "password" };
    }
    if (tooMany(`buyer-new:${await visitor()}`, 8) || tooMany("buyer-new", 120)) return { error: WAIT };
    if (await unscopedDb.marketBuyer.findUnique({ where: { email: email.data }, select: { id: true } })) return { error: "You have an account with this email already. Sign in first; the link is above this form.", field: "email" };
    who = { email: email.data, passwordHash: await hashBuyerPassword(password) };
  }
  if (tooMany(`order:${await visitor()}`, 15)) return { error: WAIT };

  const there = await stillInShopify(item.id, choice?.name);
  if (there === "NOT_THIS_CHOICE") return { error: `Sorry, ${choice?.name} has just sold out. Please choose another one.`, field: "choice" };
  if (there === "SOLD") return { error: "Sorry, this piece has just been sold. It is off the marketplace now." };

  let placed;
  try {
    placed = await placeOrder(item, offer, to, words, who, found.personal ? orderedLettering(formData.get("lettering"), formData.get("design")) : null);
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    return { error: "You have an account with this email already. Sign in first; the link is above this form.", field: "email" };
  }
  if ("error" in placed) return placed;
  const { order } = placed;
  after(() => tellShop(order, order.isOffer ? "New offer from the marketplace" : "New order from the marketplace"));
  if (!buyer) await signInBuyer(order.buyerId);
  return { go: `/my-orders/${order.id}?new=1` };
}

/**
 * Buying a piece that is paid for at once (src/lib/shopifyBuy.ts): no order and
 * no account here, the buyer goes on to the store's checkout with what they chose.
 */
export async function payInStore(itemId: string, formData: FormData): Promise<FieldFormResult> {
  if (!(await isMarketplaceHost())) return { error: "Pieces are bought on the marketplace." };
  if (formData.get("website")) return { error: WAIT };
  const found = await publicItem({ id: itemId });
  const at = found?.takesOrders ? await paidInStore(found) : null;
  if (!found || !at) return { error: "This piece can't be paid for here any more. Load this page again to see how to buy it." };

  const choice = found.choices.find((c) => c.name === formData.get("choice"));
  if (found.choices.length > 0 && !choice) return { error: "Choose which one you would like.", field: "choice" };
  const ringSize = found.category === "RING" ? ringSizeWords(formData.get("ringSize")) : null;
  if (found.category === "RING" && !ringSize) return { error: "Choose your ring size, or say that you are not sure.", field: "ringSize" };
  if (tooMany(`pay:${await visitor()}`, 30)) return { error: WAIT };

  const sold = "Sorry, this piece has just been sold. It is off the marketplace now.";
  const there = await stillInShopify(found.id, choice?.name);
  if (there === "NOT_THIS_CHOICE") return { error: `Sorry, ${choice?.name} has just sold out. Please choose another one.`, field: "choice" };
  if (there === "SOLD") return { error: sold };

  const made = await storeCheckout(found.id, { choice: choice?.name ?? null, lettering: found.personal ? orderedLettering(formData.get("lettering"), formData.get("design")) : null, ringSize, shop: found.business.name, sku: found.sku });
  if ("url" in made) return { go: made.url };
  if ("gone" in made) return { error: choice ? `Sorry, ${choice.name} has just sold out. Please choose another one.` : sold, ...(choice ? { field: "choice" } : {}) };
  console.error(`The checkout of ${at.store} could not be opened for ${found.sku}: ${made.problem}`);
  return { error: `${at.name}'s checkout can't be opened at the moment. You have not paid anything. Please try again in a few minutes.` };
}

export async function moveMyOrder(id: string, move: BuyerMove): Promise<FieldFormResult> {
  const buyer = await getBuyer();
  if (!buyer) return { error: "Please sign in again." };
  if (move === "pay") {
    if (tooMany(`buyer-pay:${buyer.id}`, 30)) return { error: WAIT };
    const page = await payPageFor(buyer.id, id);
    revalidatePath("/my-orders", "layout");
    return "url" in page ? { go: page.url } : page;
  }
  if (move === "problem") return { error: "Write what is wrong." };
  const { error } = await buyerMove(buyer.id, id, move);
  if (!error && move === "cancel") await afterCancel(id);
  revalidatePath("/my-orders", "layout");
  if (error) return { error };
}

export async function writeToShop(id: string, formData: FormData): Promise<FieldFormResult> {
  const buyer = await getBuyer();
  if (!buyer) return { error: "Please sign in again." };
  const body = String(formData.get("body") ?? "").trim();
  if (!body || body.length > NOTE_LENGTH) return { error: body ? "Please make the message shorter." : "Write your message first.", field: "body" };
  if (tooMany(`buyer-note:${buyer.id}`, 30)) return { error: WAIT };
  const { error } = await writeNote({ buyerId: buyer.id }, id, body);
  if (error) return { error };
  revalidatePath("/my-orders/[id]", "page");
}

/** The buyer's own words about an order that is done. Buyers see them on the shop's page. */
export async function reviewOrder(id: string, formData: FormData): Promise<FieldFormResult> {
  const buyer = await getBuyer();
  if (!buyer) return { error: "Please sign in again." };
  const stars = Number(formData.get("stars"));
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { error: "Choose how it was.", field: "stars" };
  const body = String(formData.get("review") ?? "").trim();
  if (body.length > REVIEW_LENGTH) return { error: "Please make it shorter.", field: "review" };
  if (tooMany(`review:${buyer.id}`, 20)) return { error: WAIT };
  const { error } = await saveReview(buyer, id, stars, body);
  if (error) return { error };
  revalidatePath("/my-orders/[id]", "page");
}

export async function signIn(next: string, formData: FormData): Promise<FieldFormResult> {
  if (!(await isMarketplaceHost())) return { error: "Buyers sign in on the marketplace." };
  const email = String(formData.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  if (tooMany(`buyer-in:${await visitor()}`, 20, QUARTER) || tooMany(`buyer-in-as:${email}`, 8, QUARTER)) return { error: "Too many tries. Please wait 15 minutes and try again." };
  const buyer = await buyerWithPassword(email, String(formData.get("password") ?? "").slice(0, 200));
  if (!buyer) return { error: "That email and password don't belong together. Check both and try again." };
  await signInBuyer(buyer.id);
  return { go: safeNext(next) };
}

export async function signOut(): Promise<FieldFormResult> {
  await signOutBuyer();
  return { go: "/" };
}

/** Says the same whether or not there is such an account. */
export async function askNewPassword(formData: FormData): Promise<FieldFormResult> {
  const base = marketUrl();
  if (!(await isMarketplaceHost()) || !base || !emailConfigured()) return { error: "We can't send emails at the moment. Please write to us on the Help page." };
  const email = emailBox.safeParse(String(formData.get("email") ?? ""));
  if (!email.success) return { error: email.error.issues[0].message, field: "email" };
  if (tooMany(`buyer-pw:${await visitor()}`, 6) || tooMany(`buyer-pw-for:${email.data}`, 3)) return { error: WAIT };
  after(async () => {
    const buyer = await unscopedDb.marketBuyer.findUnique({ where: { email: email.data } });
    if (!buyer) return;
    const url = new URL(`/my-orders/password?key=${await newPasswordKey(buyer)}`, base).toString();
    await sendEmail({
      to: buyer.email,
      subject: "Choose a new password for GemLog Marketplace",
      html: `<p>Hello,</p><p>Use this link within one hour to choose a new password for your orders:</p><p><a href="${url}">${url}</a></p><p>If you didn't ask for it, you can ignore this email.</p>`,
    }).catch((err) => console.error("New password e-mail failed", err));
  });
  return { go: "/my-orders/password?sent=1" };
}

export async function saveNewPassword(given: string, formData: FormData): Promise<FieldFormResult> {
  if (!(await isMarketplaceHost())) return { error: "Buyers sign in on the marketplace." };
  if (tooMany(`buyer-pw-set:${await visitor()}`, 20)) return { error: WAIT };
  const buyer = await buyerForNewPassword(given);
  if (!buyer) return { error: "This link has been used, or is older than an hour. Ask for a new one." };
  const password = String(formData.get("password") ?? "").slice(0, 200);
  try {
    assertStrongOwnerPassword(password);
  } catch (err) {
    return { error: (err as Error).message, field: "password" };
  }
  await unscopedDb.marketBuyer.update({ where: { id: buyer.id }, data: { passwordHash: await hashBuyerPassword(password), passwordChangedAt: new Date() } });
  await signInBuyer(buyer.id);
  return { go: "/my-orders" };
}

export async function somethingIsWrong(id: string, formData: FormData): Promise<FieldFormResult> {
  const buyer = await getBuyer();
  if (!buyer) return { error: "Please sign in again." };
  if (tooMany(`buyer-wrong:${buyer.id}`, 20)) return { error: WAIT };
  const text = String(formData.get("wrong") ?? "").trim().slice(0, NOTE_LENGTH);
  if (text.length < 10) return { error: "Write in a sentence or two what is wrong.", field: "wrong" };
  const { error } = await reportWrong(buyer.id, id, text);
  revalidatePath("/my-orders", "layout");
  return error ? { error } : undefined;
}
