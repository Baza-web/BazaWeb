import "server-only";
import type { ListingHelp, Prisma } from "@prisma/client";
import { aiConfigured, listingAnswer } from "./ai";
import type { ActiveSession } from "./auth";
import { db, unscopedDb } from "./db";
import { giftStones, leftWords, monthOf, nextSource, planStones, stonesLeft, type HelpAccount, type HelpLeft } from "./listingHelpRules";
import { NEW_KEY, listingPrompt, wordsFrom, type ListingFacts, type ListingWords } from "./listingWords";
import { findPiece, isShopkeeper } from "./myShop";
import { branchScope } from "./rbac";
import { ACCESS, accessNow, onTrial } from "./upgradeRules";
import type { Help, HelpOn } from "@/components/listing-help/HelpContext";

/**
 * The listing helper: a clean background for a piece's photos (made in the
 * seller's own browser, src/components/photo-editor) and its name, text and
 * captions (made by the AI, checked by src/lib/listingWords.ts). Both count as
 * one stone, once, when the first result is there. Without an AI key only the
 * words are missing; listing by hand always works.
 */
const ACCOUNT = { ...ACCESS, grantedFree: true, practiceFilledAt: true, helpExtra: true } as const satisfies Prisma.BusinessSelect;

export const wordsReady = () => aiConfigured();

async function leftIn(tx: Prisma.TransactionClient, businessId: string, now: Date): Promise<HelpLeft> {
  const b = await tx.business.findUniqueOrThrow({ where: { id: businessId }, select: ACCOUNT });
  const account: HelpAccount = { ...accessNow(b, now), trying: onTrial(b, now), grantedFree: b.grantedFree, practice: b.practiceFilledAt !== null };
  const [planUsed, giftUsed] = await Promise.all([
    tx.listingHelp.count({ where: { businessId, month: monthOf(now), source: "PLAN" } }),
    tx.listingHelp.count({ where: { businessId, source: "GIFT" } }),
  ]);
  return { plan: planStones(account), planUsed, gift: giftStones(account, process.env.LISTING_HELPER_GIFT), giftUsed, extra: b.helpExtra };
}

export const helpLeft = (businessId: string, now = new Date()) => leftIn(unscopedDb, businessId, now);

/** What was counted for this piece already. A mark from the form of a new piece is worth nothing once that piece is saved, so one stone can't be used for many. */
export async function countedFor(businessId: string, on: HelpOn): Promise<ListingHelp | null | "used"> {
  if ("itemId" in on) return unscopedDb.listingHelp.findFirst({ where: { businessId, itemId: on.itemId }, orderBy: { createdAt: "desc" } });
  const row = await unscopedDb.listingHelp.findUnique({ where: { businessId_key: { businessId, key: on.key } } });
  return row?.itemId ? "used" : row;
}

/** Counts the stone, once. The business's own row is held meanwhile, so two phones can't both take the last one. Null: none left. */
export async function countStone(businessId: string, on: HelpOn, now = new Date()): Promise<ListingHelp | null> {
  return unscopedDb.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Business" WHERE "id" = ${businessId} FOR UPDATE`;
    const itemId = "itemId" in on ? on.itemId : null;
    const key = "itemId" in on ? `item:${on.itemId}` : on.key;
    const had = await tx.listingHelp.findFirst({ where: { businessId, OR: [{ key }, ...(itemId ? [{ itemId }] : [])] }, orderBy: { createdAt: "desc" } });
    if (had) return had;
    const source = nextSource(await leftIn(tx, businessId, now));
    if (!source) return null;
    if (source === "EXTRA") await tx.business.update({ where: { id: businessId }, data: { helpExtra: { decrement: 1 } } });
    return tx.listingHelp.create({ data: { businessId, key, itemId, month: monthOf(now), source } });
  });
}

/** The new piece is saved: what was counted for its form is the piece's from now on. True when there are words to share. */
export async function joinPiece(businessId: string, key: string, itemId: string): Promise<boolean> {
  if (!NEW_KEY.test(key)) return false;
  const { count } = await unscopedDb.listingHelp.updateMany({ where: { businessId, key, itemId: null }, data: { itemId } });
  return count > 0 && (await unscopedDb.listingHelp.count({ where: { businessId, key, tries: { gt: 0 } } })) > 0;
}

/** Works on My shop: a free shop, or somebody who runs one of a business's shops. */
export const onMyShop = (session: ActiveSession) => session.tools.includes("shop") || isShopkeeper(session);

/** On My shop the pieces that page can change; for the whole system everything that isn't sold. */
export const findForHelp = (session: ActiveSession, id: string) =>
  onMyShop(session) ? findPiece(session, id) : db.inventoryItem.findFirst({ where: { id, ...branchScope(session), status: { not: "SOLD" } } });

/** Who may order more, and pays for it: the owner, once we have looked at the shop. */
export async function orderState(session: ActiveSession): Promise<Help["order"]> {
  const b = await unscopedDb.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { helpAskedAt: true, practiceFilledAt: true, marketStatus: true, tools: true } });
  if (b.helpAskedAt) return "asked";
  return session.roles.includes("OWNER") && !b.practiceFilledAt && (b.tools.length === 0 || b.marketStatus === "APPROVED") ? "can" : "no";
}

/** What the form needs to know (src/components/listing-help/HelpContext.tsx). */
export async function helpFor(session: ActiveSession, on: HelpOn): Promise<Help> {
  const [left, had, order] = await Promise.all([helpLeft(session.businessId), countedFor(session.businessId, on), orderState(session)]);
  const counted = had !== null && had !== "used";
  return { on, left: leftWords(left), open: counted || stonesLeft(left) > 0, counted, words: wordsReady(), order };
}

export type Written = { words: ListingWords; triesLeft: number } | { error: "none-left" | "failed" | "enough" };

/** Asks the AI, checks the answer, counts the stone, and keeps the words with it. Nothing is counted when nothing came back. */
export async function writeWords(session: ActiveSession, on: HelpOn, facts: ListingFacts, photo: { buffer: Buffer; mediaType: string } | null, maxTries: number): Promise<Written> {
  const { businessId } = session;
  const had = await countedFor(businessId, on);
  if (had === "used") return { error: "failed" };
  if (had && had.tries >= maxTries) return { error: "enough" };
  if (!had && stonesLeft(await helpLeft(businessId)) === 0) return { error: "none-left" };
  const answer = await listingAnswer(listingPrompt(facts, photo !== null), photo);
  const words = wordsFrom(answer?.text ?? null, facts);
  if (!answer || !words) return { error: "failed" };
  const row = await countStone(businessId, on);
  if (!row) return { error: "none-left" };
  const { tries } = await unscopedDb.listingHelp.update({
    where: { id: row.id },
    data: { words, tries: { increment: 1 }, tokensIn: { increment: answer.tokensIn }, tokensOut: { increment: answer.tokensOut } },
    select: { tries: true },
  });
  return { words, triesLeft: Math.max(0, maxTries - tries) };
}
