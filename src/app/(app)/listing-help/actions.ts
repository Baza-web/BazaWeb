"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FieldFormResult } from "@/components/FieldForm";
import type { HelpOn } from "@/components/listing-help/HelpContext";
import { logActivity } from "@/lib/activityLog";
import { requireSession, type ActiveSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { initiateEdit } from "@/lib/editRequests";
import { countStone, countedFor, findForHelp, helpLeft, onMyShop, orderState, writeWords } from "@/lib/listingHelp";
import { EXTRA_STONES, MAX_TRIES, leftWords } from "@/lib/listingHelpRules";
import { NEW_KEY, buyersWillAsk, factsFromForm, factsOf, type ListingWords } from "@/lib/listingWords";
import { canRunShop, isShopkeeper } from "@/lib/myShop";
import { photosFrom } from "@/lib/piecePhotos";
import { spinFrom } from "@/lib/pieceSpin";
import { followsShopify } from "@/lib/shopifyShelf";
import { tellPlatformOwner } from "@/lib/tellOwner";
import { detectFileKind, saveUploadedFile } from "@/lib/uploads";
import { tooMany } from "@/lib/visitorLimit";

const NONE_LEFT = "You have no stones left for the helper. You can write it yourself, or order more.";
const GONE = "This piece can't be changed here any more.";

async function helperSession(): Promise<ActiveSession> {
  const session = await requireSession({ shopkeeper: true });
  if (!canRunShop(session) && !isShopkeeper(session)) throw new Error("Forbidden");
  return session;
}

/** What the browser says the help is for, looked at again here: a piece of this shop, or a form's own mark. */
async function read(session: ActiveSession, on: HelpOn) {
  if (on && "itemId" in on) {
    const item = await findForHelp(session, String(on.itemId));
    return item ? { on: { itemId: item.id }, item } : null;
  }
  return on && NEW_KEY.test(String(on.key)) ? { on: { key: String(on.key) }, item: null } : null;
}

const now = async (session: ActiveSession) => leftWords(await helpLeft(session.businessId));

/** The first photo of this stone has its new background: the stone is counted, once. */
export async function countPhoto(asked: HelpOn): Promise<{ left: string } | { error: string }> {
  const session = await helperSession();
  const found = await read(session, asked);
  if (!found || (await countedFor(session.businessId, found.on)) === "used") return { error: GONE };
  if (!(await countStone(session.businessId, found.on))) return { error: NONE_LEFT };
  return { left: await now(session) };
}

/** Name, text and captions. `form` has the boxes as they are now; without a kind of piece in it, the saved piece is meant. */
export async function askWords(asked: HelpOn, form: FormData): Promise<{ words: ListingWords; ask: string | null; triesLeft: number; left: string } | { error: string }> {
  const session = await helperSession();
  const found = await read(session, asked);
  if (!found) return { error: GONE };
  if (tooMany(`words:${session.businessId}`, 150)) return { error: "That's a lot in one hour. Please try again a little later." };

  const had = await countedFor(session.businessId, found.on);
  if (had === "used") return { error: GONE };
  const helped = (had?.words ?? null) as ListingWords | null;
  const facts = !form.has("category") && found.item ? factsOf(found.item, helped) : factsFromForm(form, helped);
  if (facts.category === "LOOSE_STONE" && !facts.gemstoneType) return { error: "Write which stone it is first. The helper only uses what you know." };

  const file = form.get("small");
  let photo: { buffer: Buffer; mediaType: string } | null = null;
  if (file instanceof File && file.size > 0 && file.size < 1_500_000) {
    const buffer = Buffer.from(await file.arrayBuffer());
    if (detectFileKind(buffer)?.ext === ".jpg") photo = { buffer, mediaType: "image/jpeg" };
  }
  const result = await writeWords(session, found.on, facts, photo, MAX_TRIES);
  if ("error" in result) {
    return { error: { "none-left": NONE_LEFT, enough: `You have tried ${MAX_TRIES} times for this stone. Change the last words by hand.`, failed: "The helper couldn't write it now. Nothing was counted. Try again, or write it yourself." }[result.error] };
  }
  if (found.item) revalidatePath(`/listing-help/${found.item.id}`);
  return { ...result, ask: buyersWillAsk(facts), left: await now(session) };
}

/** Photos, name and text of a piece in the whole system's stock. On My shop all of a piece is on its own page there. */
export async function saveListing(itemId: string, form: FormData): Promise<FieldFormResult> {
  const session = await helperSession();
  if (onMyShop(session)) throw new Error("Forbidden");
  const item = await findForHelp(session, String(itemId));
  if (!item) return { error: GONE };
  if (await followsShopify(session.businessId, item.id)) return { error: "This piece follows your Shopify shop. Change it there." };
  const name = String(form.get("name") ?? "").trim().slice(0, 120);
  if (name.length < 3) return { error: "Give the piece a name, for example “Blue sapphire, oval”.", field: "name" };
  const onlineDescription = String(form.get("onlineDescription") ?? "").trim().slice(0, 3000) || null;
  const images = await photosFrom(form, item.images);
  if ("error" in images) return { ...images, field: "photos" };
  // Taking the last photo off by accident is easy, and nothing brings it back.
  if (images.length === 0 && item.images.length > 0) return { error: "Keep at least one photo.", field: "photos" };
  let status;
  try {
    ({ status } = await initiateEdit(session, "INVENTORY", item.id, `${item.sku} — ${item.name}`, "Photos, name and text for buyers", { name, onlineDescription, images }));
  } catch {
    return { error: "A change to this piece is waiting for approval. It has to be decided first." };
  }
  await logActivity(session, { action: "LISTING_CHANGED", entityType: "INVENTORY", entityId: item.id, entityLabel: item.sku, summary: `Changed the photos or words of ${name}` });
  revalidatePath(`/inventory/${item.id}`);
  revalidatePath(`/listing-help/${item.id}`);
  redirect(`/listing-help/${item.id}?done=${status === "applied" ? "saved" : "asked"}`);
}

/** The view buyers can turn. Its own form: a piece that follows Shopify can have one too, because Shopify never writes it. */
export async function saveSpin(itemId: string, form: FormData): Promise<FieldFormResult> {
  const session = await helperSession();
  if (session.tools.includes("shop")) throw new Error("Forbidden");
  if (tooMany(`spin:${session.businessId}`, 120)) return { error: "That's a lot in one hour. Please try again a little later." };
  const item = await findForHelp(session, String(itemId));
  if (!item) return { error: GONE };
  const spin = await spinFrom(form);
  if (spin && "error" in spin) return { ...spin, field: "spin" };
  if (spin) {
    await db.inventoryItem.update({ where: { id: item.id }, data: spin });
    await logActivity(session, { action: "LISTING_CHANGED", entityType: "INVENTORY", entityId: item.id, entityLabel: item.sku, summary: `${spin.spinFiles.length > 0 ? "Added" : "Took out"} the turning view of ${item.name}` });
  }
  revalidatePath(`/listing-help/${item.id}`);
  redirect(`/listing-help/${item.id}?done=saved`);
}

/**
 * For a piece that follows Shopify: the first photo made here, the turning
 * view, or both. Straight onto the piece, like the view above: Shopify's own
 * photos stay where they are, right behind it.
 */
export async function saveReady(itemId: string, form: FormData): Promise<{ error?: string }> {
  const session = await helperSession();
  if (session.tools.includes("shop")) throw new Error("Forbidden");
  if (tooMany(`ready:${session.businessId}`, 240)) return { error: "That's a lot in one hour. Please try again a little later." };
  const item = await findForHelp(session, String(itemId));
  if (!item || !(await followsShopify(session.businessId, item.id))) return { error: GONE };

  const spin = await spinFrom(form);
  if (spin && "error" in spin) return spin;
  const file = form.get("cover");
  const theirs = item.images.filter((src) => src !== item.ownCover);
  let cover: { ownCover: string | null; images: string[] } | null = null;
  if (file === "none") cover = { ownCover: null, images: theirs };
  else if (file instanceof File && file.size > 0) {
    const saved = file.size < 8_000_000 && file.type.startsWith("image/") ? await saveUploadedFile(file, "inventory") : null;
    if (!saved) return { error: "The photo couldn't be saved. Please make it again." };
    cover = { ownCover: saved, images: [saved, ...theirs] };
  }
  if (!spin && !cover) return { error: "There is nothing to save." };
  await db.inventoryItem.update({ where: { id: item.id }, data: { ...spin, ...cover } });
  const did = [cover && (cover.ownCover ? "Gave a new first photo" : "Took out the first photo made here"), spin && (spin.spinFiles.length > 0 ? "Added the turning view" : "Took out the turning view")].filter(Boolean).join(". ");
  await logActivity(session, { action: "LISTING_CHANGED", entityType: "INVENTORY", entityId: item.id, entityLabel: item.sku, summary: `${did}: ${item.name}` });
  revalidatePath(`/listing-help/${item.id}`);
  return {};
}

/** Says the business wants more. Charges nobody: we write to them, and add the stones when the money is there. */
export async function orderStones(): Promise<{ error?: string }> {
  const session = await helperSession();
  const state = await orderState(session);
  if (state === "asked") return {};
  if (state === "no") return { error: "Only the owner of an approved shop can order more." };
  const { count } = await db.business.updateMany({ where: { id: session.businessId, helpAskedAt: null }, data: { helpAskedAt: new Date() } });
  if (count > 0) {
    await logActivity(session, { action: "HELP_ORDERED", entityType: "BUSINESS", entityId: session.businessId, entityLabel: session.businessName, summary: `Ordered ${EXTRA_STONES.stones} stones for the listing helper (${EXTRA_STONES.price})` });
    after(() => tellPlatformOwner({ title: "A shop wants more listing help", body: `${session.businessName} ordered ${EXTRA_STONES.stones} stones, ${EXTRA_STONES.price}.`, link: "/platform-admin/shops#more-stones" }));
  }
  revalidatePath("/", "layout");
  return {};
}
