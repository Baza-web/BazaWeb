"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldFormResult } from "@/components/FieldForm";
import { logActivity } from "@/lib/activityLog";
import { askingPrice, dealerPrice, isCurrencyCode } from "@/lib/currency";
import { db } from "@/lib/db";
import { initiateDeletion } from "@/lib/deletion";
import { ratesForBusiness } from "@/lib/exchangeRates";
import { gemDetailsFromForm } from "@/lib/gemDetails";
import { ensureItemLabelCodes } from "@/lib/itemQr";
import { findPiece, pieceLimit, requireShopSession } from "@/lib/myShop";
import { newContactNumber } from "@/lib/marketTrust";
import { MAX_PHOTOS } from "@/lib/pieceForm";
import { pricedIn } from "@/lib/rateMath";
import { canManageIntegrations } from "@/lib/rbac";
import { recordMovement } from "@/lib/stockMovements";
import { saveUploadedFile } from "@/lib/uploads";
import { tooMany } from "@/lib/visitorLimit";
import { WHATSAPP_HELP, whatsAppDigits } from "@/lib/whatsappNumber";

const words = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const weight = z.string().trim().transform((v, ctx) => {
  if (!v) return null;
  const n = Number(v.replace(",", "."));
  if (Number.isFinite(n) && n > 0 && n < 100_000) return n;
  ctx.addIssue({ code: "custom", message: "Write the weight as a number, for example 2.35." });
  return z.NEVER;
});

const pieceSchema = z.object({
  category: z.enum(["LOOSE_STONE", "RING", "NECKLACE", "PENDANT", "EARRING", "BRACELET", "BANGLE", "OTHER"], { message: "Choose what it is." }),
  name: z.string().trim().min(3, "Give the piece a name, for example “Blue sapphire, oval”.").max(120),
  gemstoneType: words(60),
  caratWeight: weight,
  cut: words(60),
  clarity: words(60),
  certification: words(120),
  metalType: words(60),
  metalPurity: words(30),
  grossWeightG: weight,
  sellingPrice: z.string().transform((v, ctx) => {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0 && n < 1e12) return n;
    ctx.addIssue({ code: "custom", message: "Write your price. You can still hide it from buyers." });
    return z.NEVER;
  }),
  quantity: z.coerce.number({ message: "Write how many you have." }).int("Write how many you have.").min(1, "Write how many you have.").max(10_000),
  onlineDescription: words(3000),
});

class Full extends Error {}

/** Refuses the piece after the last free place. The business's own row is locked first, so two phones can't both take it. */
async function takeAPlace(tx: Prisma.TransactionClient, businessId: string, limit: number | null) {
  if (limit === null) return;
  await tx.$queryRaw`SELECT "id" FROM "Business" WHERE "id" = ${businessId} FOR UPDATE`;
  if ((await tx.inventoryItem.count({ where: { businessId, status: { not: "SOLD" } } })) >= limit) throw new Full();
}
const fullMessage = (limit: number | null) => `Your free shop is full: ${limit} pieces. Mark one as sold or delete one, or write to us to have more.`;

/** The photos in the order they were put: `keep:<address>` for one the piece has already, `new:<n>` for the n-th file sent. */
async function photosFrom(formData: FormData, had: string[]): Promise<string[] | { error: string }> {
  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const order = formData.getAll("photo").map(String).slice(0, MAX_PHOTOS);
  const photos: string[] = [];
  for (const entry of order) {
    const [kind, ...rest] = entry.split(":");
    const value = rest.join(":");
    if (kind === "keep") {
      if (had.includes(value)) photos.push(value);
      continue;
    }
    const file = files[Number(value)];
    if (!file) continue;
    const saved = file.type.startsWith("image/") ? await saveUploadedFile(file, "inventory") : null;
    if (!saved) return { error: "One of the photos couldn't be used. Take it out and try another." };
    photos.push(saved);
  }
  return photos;
}

/** Adds a piece (`itemId` null) or changes one. */
export async function savePiece(itemId: string | null, formData: FormData): Promise<FieldFormResult> {
  const session = await requireShopSession();
  if (tooMany(`piece:${session.businessId}`, 120)) return { error: "That's a lot of changes in one hour. Please try again a little later." };
  const item = itemId ? await findPiece(session, itemId) : null;
  if (itemId && !item) return { error: "This piece can't be changed here any more." };

  const parsed = pieceSchema.safeParse(Object.fromEntries(Object.keys(pieceSchema.shape).map((k) => [k, String(formData.get(k) ?? "")])));
  if (!parsed.success) {
    const { message, path } = parsed.error.issues[0];
    return { error: message, field: String(path[0]) };
  }
  const { sellingPrice, quantity, ...details } = parsed.data;
  const gem = gemDetailsFromForm(formData);
  if (details.category === "LOOSE_STONE") {
    if (!details.gemstoneType) return { error: "Write which stone it is, for example Sapphire.", field: "gemstoneType" };
    if (!gem.treatment) return { error: "Say if the stone is treated. If you don't know, write “Not tested”.", field: "treatment" };
  }

  const typed = formData.get("priceCurrency");
  const currency = isCurrencyCode(typed) ? typed : session.currency;
  const asking = item && askingPrice(item, session.currency);
  let prices = {};
  if (!asking || asking.amount !== sellingPrice || asking.currency !== currency) {
    const dealer = item && dealerPrice(item, session.currency);
    const priced = pricedIn(currency, { selling: sellingPrice, trade: dealer?.currency === currency ? dealer.amount : null }, await ratesForBusiness(session.businessId, session.currency));
    if ("error" in priced) return { error: priced.error, field: "sellingPrice" };
    prices = priced.data;
  }

  const limit = pieceLimit(session);
  if (!item && limit !== null && (await db.inventoryItem.count({ where: { status: { not: "SOLD" } } })) >= limit) return { error: fullMessage(limit) };
  if (!formData.has("photo")) return { error: "Add at least one photo. Buyers look at the photo first.", field: "photos" };
  const images = await photosFrom(formData, item?.images ?? []);
  if ("error" in images) return { ...images, field: "photos" };
  if (images.length === 0) return { error: "Add at least one photo. Buyers look at the photo first.", field: "photos" };

  const data = { ...details, ...gem, ...prices, images, publicShowPrice: formData.get("hidePrice") !== "on" };
  if (item) {
    await db.inventoryItem.update({ where: { id: item.id }, data: { ...data, ...(item.status === "SOLD" ? {} : { quantity }) } });
    await logActivity(session, { action: "SHOP_PIECE_CHANGED", entityType: "INVENTORY", entityId: item.id, entityLabel: item.sku, summary: `Changed ${details.name} in the shop` });
  } else {
    const branchId = session.branchId ?? (await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" }, select: { id: true } })).id;
    let created;
    try {
      created = await db.$transaction(async (tx) => {
        await takeAPlace(tx as Prisma.TransactionClient, session.businessId, limit);
        const row = await tx.inventoryItem.create({
          data: { ...data, sellingPrice, ...prices, quantity, sku: `S-${Date.now().toString(36).toUpperCase()}`, costPrice: 0, visibility: "PUBLIC", branchId, businessId: session.businessId },
        });
        await recordMovement(tx, { itemId: row.id, type: "CREATED", holder: { type: "SHOP", branchId }, quantity, caratAfter: row.caratWeight, staffId: session.staffId });
        return row;
      });
    } catch (err) {
      if (err instanceof Full) return { error: fullMessage(limit) };
      throw err;
    }
    // Every item gets its own QR label code (src/lib/itemQr.ts), ready for when the shop takes the stock part.
    await ensureItemLabelCodes([created.id], session.staffId);
    await logActivity(session, { action: "SHOP_PIECE_ADDED", entityType: "INVENTORY", entityId: created.id, entityLabel: created.sku, summary: `Added ${created.name} to the shop` });
  }
  revalidatePath("/my-shop", "layout");
  redirect(`/my-shop?done=${item ? "changed" : "added"}`);
}

/** One tap in the list: hide it, show it again, sold one, or put a sold one back. */
export async function movePiece(itemId: string, what: "hide" | "show" | "sold" | "back") {
  const session = await requireShopSession();
  const item = await findPiece(session, itemId);
  let done: string = what;
  if (!item) redirect("/my-shop?done=gone");
  const only = (status: "IN_STOCK" | "SOLD", data: Prisma.InventoryItemUpdateManyMutationInput) => db.inventoryItem.updateMany({ where: { id: item.id, status }, data });

  if (what === "hide") await only("IN_STOCK", { visibility: "SHOP" });
  if (what === "show") {
    // After trying the whole system there can be more pieces than a free shop shows.
    const limit = pieceLimit(session);
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Business" WHERE "id" = ${session.businessId} FOR UPDATE`;
      if (limit !== null && (await tx.inventoryItem.count({ where: { visibility: "PUBLIC", status: { not: "SOLD" }, id: { not: item.id } } })) >= limit) done = "full-show";
      else await tx.inventoryItem.updateMany({ where: { id: item.id, status: "IN_STOCK" }, data: { visibility: "PUBLIC" } });
    });
  }
  if (what === "sold") {
    // The last one leaves the shop; of several, one less. Each asks the database again, so two taps are two sales and never less than none.
    const { count } = await db.inventoryItem.updateMany({ where: { id: item.id, status: "IN_STOCK", quantity: { gt: 1 } }, data: { quantity: { decrement: 1 } } });
    if (count === 0) await only("IN_STOCK", { status: "SOLD", quantity: 0 });
    else done = "sold-one";
  }
  if (what === "back") {
    try {
      await db.$transaction(async (tx) => {
        await takeAPlace(tx as Prisma.TransactionClient, session.businessId, pieceLimit(session));
        await tx.inventoryItem.updateMany({ where: { id: item.id, status: "SOLD" }, data: { status: "IN_STOCK", quantity: 1 } });
      });
    } catch (err) {
      if (!(err instanceof Full)) throw err;
      done = "full";
    }
  }
  const said = { hide: "Hid", show: "Showed", sold: "Marked as sold:", back: "Put back:" }[what];
  if (!done.startsWith("full")) await logActivity(session, { action: "SHOP_PIECE_MOVED", entityType: "INVENTORY", entityId: item.id, entityLabel: item.sku, summary: `${said} ${item.name}` });
  revalidatePath("/my-shop", "layout");
  redirect(`/my-shop?done=${done}`);
}

export async function deletePiece(itemId: string) {
  const session = await requireShopSession();
  const item = await findPiece(session, itemId);
  if (!item) redirect("/my-shop?done=gone");
  let done = "deleted";
  try {
    const { status } = await initiateDeletion(session, "INVENTORY", item.id, `${item.sku} — ${item.name}`);
    if (status === "requested") done = "asked";
  } catch {
    done = "not-deleted"; // it has history in another part of the system
  }
  revalidatePath("/my-shop", "layout");
  redirect(`/my-shop?done=${done}`);
}

/** The number buyers write to, and whether the shop is open. The owner's own choice; being approved is a separate thing. */
export async function saveShopDetails(formData: FormData): Promise<FieldFormResult> {
  const session = await requireShopSession();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const number = whatsAppDigits(String(formData.get("whatsapp") ?? ""));
  if (!number) return { error: `That number isn't complete. ${WHATSAPP_HELP}`, field: "whatsapp" };
  await db.business.update({ where: { id: session.businessId }, data: { ...(await newContactNumber(session.businessId, number)), storefrontEnabled: formData.get("open") === "on" } });
  revalidatePath("/my-shop", "layout");
  redirect("/my-shop?done=details");
}
