"use server";

import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { redirect } from "next/navigation";
import { nextInvoiceNumber } from "@/lib/invoiceNumbers";
import { db, type TxClient } from "@/lib/db";
import { requireSessionOrRedirect, type ActiveSession } from "@/lib/auth";
import { asCurrency, CURRENCY_CODES, formatRate, isUsableRate, type CurrencyCode } from "@/lib/currency";
import { moneyState } from "@/lib/shopifyOrderRules";
import { orderToSell, waitingOrders } from "@/lib/shopifyOrders";
import { ratesForBusiness } from "@/lib/exchangeRates";
import { outstandingOf, paymentEffect, rateLooksWrong, saleMoney } from "@/lib/saleMoney";
import { revalidatePath } from "next/cache";
import { canRecordSale, isCompanyWide, COMPANY_WIDE_ROLES, branchScope, canDeleteOrRequest } from "@/lib/rbac";
import { notifyStaff } from "@/lib/notifications";
import { round2, formatMoney } from "@/lib/utils";
import { detectFileKind } from "@/lib/uploads";
import { extractOrderFromImage, extractOrderFromText, aiConfigured } from "@/lib/ai";
import { settlePiece } from "@/lib/marketStock";
import { normalize, normalizePhone } from "@/lib/matching";
import { initiateDeletion } from "@/lib/deletion";
import { initiateEdit } from "@/lib/editRequests";
import { postSaleJournalEntry, repostSaleJournalEntry } from "@/lib/ledger";
import { earnRewardsForSale } from "@/lib/rewards";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { recordMovement } from "@/lib/stockMovements";
import { saleCostSplit } from "@/lib/saleCost";
import { syncItemStatusAfterMemo } from "@/lib/memoSales";
import { markSoldAtBooth, openBoothFor } from "@/lib/booths";

const EXT_TO_MEDIA_TYPE: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

export type ScannedLine = { inventoryItemId: string | null; itemNameGuess: string; quantity: number; priceEach: number | null };
export type ScanOrderResult = {
  customerId: string | null;
  customerNameGuess: string | null;
  lines: ScannedLine[];
  unmatchedItems: string[];
  discount: number | null;
  amountPaid: number | null;
  paymentMethod: "CASH" | "CARD" | "BANK_TRANSFER" | "MOBILE_MONEY" | "OTHER" | null;
  notes: string | null;
  error?: string;
};

const EMPTY_SCAN_RESULT: ScanOrderResult = {
  customerId: null,
  customerNameGuess: null,
  lines: [],
  unmatchedItems: [],
  discount: null,
  amountPaid: null,
  paymentMethod: null,
  notes: null,
};

/**
 * Matches already-AI-extracted order fields against one branch's real
 * Customers/Inventory. Shared by the manual "Scan an order" flow (scanOrder,
 * below) and reviewWhatsAppOrder — both end up with the same
 * ExtractedOrder shape, just from a different source (a fresh upload vs. a
 * previously-received WhatsApp message), so the matching logic itself only
 * needs to live once.
 */
async function matchExtractedOrder(
  extracted: Awaited<ReturnType<typeof extractOrderFromText>>,
  branchId: string,
): Promise<ScanOrderResult> {
  const [inventory, customers] = await Promise.all([
    db.inventoryItem.findMany({ where: { branchId, status: "IN_STOCK", quantity: { gt: 0 } } }),
    db.customer.findMany({ where: { branchId } }),
  ]);

  let customerId: string | null = null;
  if (extracted.customerPhone) {
    const phoneDigits = normalizePhone(extracted.customerPhone);
    const match = customers.find((c) => c.phone && normalizePhone(c.phone).endsWith(phoneDigits.slice(-9)));
    if (match) customerId = match.id;
  }
  if (!customerId && extracted.customerName) {
    const needle = normalize(extracted.customerName);
    const match = customers.find((c) => normalize(c.name).includes(needle) || needle.includes(normalize(c.name)));
    if (match) customerId = match.id;
  }

  const lines: ScannedLine[] = [];
  const unmatchedItems: string[] = [];
  for (const item of extracted.items) {
    const needle = normalize(item.description);
    const match = inventory.find(
      (i) =>
        normalize(i.name).includes(needle) ||
        needle.includes(normalize(i.name)) ||
        i.sku.toLowerCase() === item.description.toLowerCase().trim(),
    );
    if (match) {
      lines.push({
        inventoryItemId: match.id,
        itemNameGuess: match.name,
        quantity: Math.min(item.quantity, match.quantity),
        priceEach: item.priceEach ?? match.sellingPrice,
      });
    } else {
      unmatchedItems.push(item.description);
    }
  }

  const notes = extracted.orderNumber ? `WhatsApp order ref: ${extracted.orderNumber}${extracted.notes ? ` — ${extracted.notes}` : ""}` : extracted.notes;

  return {
    customerId,
    customerNameGuess: extracted.customerName,
    lines,
    unmatchedItems,
    discount: extracted.discount,
    amountPaid: extracted.amountPaid,
    paymentMethod: extracted.paymentMethod,
    notes,
  };
}

/**
 * Reads a screenshot (or pasted text) of a WhatsApp order and asks AI to pull
 * out the customer, items, and payment details, then tries to match each
 * item/customer against this branch's real records. Never saves anything —
 * staff review and submit the actual sale form themselves.
 */
export async function scanOrder(branchId: string, formData: FormData): Promise<ScanOrderResult> {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) throw new Error("Forbidden");

  if (!aiConfigured()) {
    return { ...EMPTY_SCAN_RESULT, error: "Order scanning isn't set up yet — ask an Admin to add ANTHROPIC_API_KEY. You can still add items manually below." };
  }

  try {
    const file = formData.get("image");
    const text = formData.get("text");

    let extracted: Awaited<ReturnType<typeof extractOrderFromText>>;
    if (file instanceof File && file.size > 0) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const detected = detectFileKind(buffer);
      if (!detected || detected.kind !== "image") {
        return { ...EMPTY_SCAN_RESULT, error: "That doesn't look like a photo — try a JPG, PNG, GIF, or WEBP screenshot." };
      }
      extracted = await extractOrderFromImage(buffer, EXT_TO_MEDIA_TYPE[detected.ext]);
    } else if (typeof text === "string" && text.trim().length > 0) {
      extracted = await extractOrderFromText(text.trim());
    } else {
      return { ...EMPTY_SCAN_RESULT, error: "Add a screenshot or paste some chat text first." };
    }

    if (extracted.items.length === 0 && !extracted.customerName) {
      return { ...EMPTY_SCAN_RESULT, error: "Couldn't find an order in that — enter the details manually below." };
    }

    return await matchExtractedOrder(extracted, branchId);
  } catch (err) {
    console.error("scanOrder failed:", err);
    return { ...EMPTY_SCAN_RESULT, error: "Something went wrong reading that — add the items manually below." };
  }
}

/**
 * Loads a previously-received WhatsApp order (captured by the webhook) and
 * matches it against the branch the reviewing staff member picked — WhatsApp
 * messages aren't branch-scoped on arrival, so this is the first point a
 * branch is known. Marks who reviewed it; actually recording the sale is
 * still a separate, explicit step (createSale), same as the manual scan.
 */
export async function reviewWhatsAppOrder(whatsappOrderId: string, branchId: string): Promise<ScanOrderResult> {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) throw new Error("Forbidden");

  const order = await db.whatsAppInboundOrder.findUniqueOrThrow({ where: { id: whatsappOrderId } });
  if (order.status !== "PENDING") {
    return { ...EMPTY_SCAN_RESULT, error: "This WhatsApp order was already reviewed by someone else." };
  }

  await db.whatsAppInboundOrder.update({
    where: { id: whatsappOrderId },
    data: { reviewedById: session.staffId, reviewedAt: new Date() },
  });

  const extracted = order.extractedJson as unknown as Awaited<ReturnType<typeof extractOrderFromText>>;
  return await matchExtractedOrder(extracted, branchId);
}

/** Marks a pending WhatsApp order as not a real order (spam, a question, already handled elsewhere) without creating a sale. */
export async function dismissWhatsAppOrder(whatsappOrderId: string) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) throw new Error("Forbidden");

  await db.whatsAppInboundOrder.update({
    where: { id: whatsappOrderId },
    data: { status: "DISMISSED", reviewedById: session.staffId, reviewedAt: new Date() },
  });
  revalidatePath("/whatsapp-orders");
}

const lineSchema = z.object({
  inventoryItemId: z.string().min(1),
  quantity: z.coerce.number().int().min(1),
  priceEach: z.coerce.number().min(0),
});

const saleSchema = z.object({
  customerId: z.string().optional(),
  branchId: z.string().min(1),
  brandId: z.string().optional(),
  discount: z.coerce.number().min(0).default(0),
  // Free-typed fallback for businesses that haven't set up tax rates yet —
  // ignored (recomputed server-side from the rate) whenever taxRateId is set.
  tax: z.coerce.number().min(0).default(0),
  taxRateId: z.string().optional(),
  amountPaid: z.coerce.number().min(0).default(0),
  paymentMethod: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY", "OTHER"]),
  notes: z.string().optional(),
  items: z.array(lineSchema).min(1),
  // Prices, discount, tax and payment above are all in this currency.
  currency: z.enum(CURRENCY_CODES),
  exchangeRate: z.coerce.number().default(1),
  rateConfirmed: z.boolean(),
});

/** An expected refusal, shown to the person at the form (any other error is hidden in production). */
class SaleRefused extends Error {}

/**
 * The rate to use for `currency`, checked on the server: a real number, and
 * close to the rate we know unless the person ticked that it is right. A
 * slipped decimal here would put a wrong amount into the books for good.
 */
async function checkedRate(session: ActiveSession, currency: CurrencyCode, typed: number, confirmed: boolean): Promise<number> {
  if (currency === session.currency) return 1;
  if (!isUsableRate(typed)) throw new SaleRefused(`Type the exchange rate: how many ${session.currency} is 1 ${currency}?`);
  const known = (await ratesForBusiness(session.businessId, session.currency)).rates[currency]?.rate;
  if (!confirmed && rateLooksWrong(typed, known)) {
    throw new SaleRefused(`1 ${currency} is about ${formatRate(known!)} ${session.currency} today, and you typed ${formatRate(typed)}. Correct it, or tick that the rate is right.`);
  }
  return typed;
}

/**
 * Records one sale. `boothId` = sold at that show booth: the stones must be at
 * the booth (AT_BOOTH) instead of in the shop, and the branch is the booth's.
 */
async function recordSale(formData: FormData, boothId: string | null = null) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) throw new Error("Forbidden");

  const booth = boothId ? await openBoothFor(session, boothId) : null;
  if (boothId && !booth) throw new SaleRefused("This booth is closed, or isn't in your branch.");
  const soldFrom = booth ? "AT_BOOTH" : "IN_STOCK";

  const branchId = booth
    ? booth.branchId
    : isCompanyWide(session.roles)
      ? String(formData.get("branchId"))
      : session.branchId ?? String(formData.get("branchId"));

  const rawItems = JSON.parse(String(formData.get("itemsJson") || "[]"));
  const whatsappOrderId = String(formData.get("whatsappOrderId") || "").trim() || null;
  // The invoice for an order made on the marketplace: its piece is kept for that buyer, so only this sale may take it.
  const marketOrderId = String(formData.get("marketOrderId") || "").trim() || null;
  const marketOrder = marketOrderId ? await db.marketOrder.findFirst({ where: { id: marketOrderId, saleId: null, status: { in: ["ACCEPTED", "SENT", "RECEIVED"] } } }) : null;
  if (marketOrderId && !marketOrder) throw new SaleRefused("This marketplace order has its invoice already, or was cancelled. Look at it under Marketplace orders.");

  // The invoice for an order from the business's own Shopify store.
  const shopifyOrderId = String(formData.get("shopifyOrderId") || "").trim() || null;
  const shopifyOrder = shopifyOrderId ? await orderToSell(session, shopifyOrderId) : null;
  if (shopifyOrderId && !shopifyOrder) throw new SaleRefused("This Shopify order has its invoice already, was put aside or was cancelled. Look at it under Shopify orders.");

  const parsed = saleSchema.parse({
    customerId: formData.get("customerId") || undefined,
    branchId,
    brandId: formData.get("brandId") || undefined,
    discount: formData.get("discount") || 0,
    tax: formData.get("tax") || 0,
    taxRateId: formData.get("taxRateId") || undefined,
    amountPaid: formData.get("amountPaid") || 0,
    paymentMethod: formData.get("paymentMethod"),
    notes: formData.get("notes") || undefined,
    items: rawItems,
    currency: formData.get("currency") || session.currency,
    exchangeRate: formData.get("exchangeRate") || 1,
    rateConfirmed: formData.get("rateConfirmed") === "on",
  });

  const itemIds = parsed.items.map((i) => i.inventoryItemId);
  if (new Set(itemIds).size !== itemIds.length) {
    throw new SaleRefused("The same item appears more than once in this sale — combine it into a single line.");
  }

  let customerName: string | null = null;
  if (parsed.customerId) {
    const customer = await db.customer.findFirst({
      where: { id: parsed.customerId, branchId: parsed.branchId },
    });
    if (!customer) throw new SaleRefused("That customer does not belong to this branch.");
    customerName = customer.name;
  }
  // A buyer met for the first time: saved as a customer together with the sale.
  const newBuyer = parsed.customerId ? null : newBuyerFrom(formData);
  if (newBuyer) customerName = newBuyer.name;

  // Re-fetch authoritative prices/stock from the DB; never trust client totals.
  // Scoped to this sale's branch and to items in the shop (or at this booth)
  // only — a stale or out-of-branch item id simply won't be found here.
  const keptItemId = itemIds.find((id) => id === marketOrder?.itemId) ?? null;
  if (marketOrder?.itemId && !keptItemId) throw new SaleRefused("The piece from the marketplace order isn't in this sale. Add it, or start the sale without the order.");
  const inventoryItems = await db.inventoryItem.findMany({
    where: {
      id: { in: itemIds },
      branchId: parsed.branchId,
      ...(keptItemId ? { OR: [{ status: soldFrom }, { id: keptItemId, status: "RESERVED" as const }] } : { status: soldFrom }),
      ...(booth ? { boothStones: { some: { boothId: booth.id, status: "OUT" as const } } } : {}),
    },
    include: { consignmentIn: { select: { agreedPrice: true } } },
  });

  // A stone held on consignment from a supplier is not our stock: its cost of
  // sale is the agreed price, fixed on the sale line and owed to the supplier.
  const consignedCostEach = new Map<string, number>();
  for (const line of parsed.items) {
    const inv = inventoryItems.find((i) => i.id === line.inventoryItemId);
    if (!inv) throw new SaleRefused(booth ? "One of these stones is no longer at this booth. Someone may have just sold it." : "One of the selected items is no longer available in this branch.");
    if (inv.quantity < line.quantity) throw new SaleRefused(`Not enough stock for ${inv.name}`);
    if (inv.consignmentIn) {
      if (inv.consignmentIn.agreedPrice === null) {
        throw new SaleRefused(
          `${inv.sku} is held on consignment and has no agreed price yet. Ask the Owner, an Admin or the Accountant to enter it on the item page, then record the sale.`,
        );
      }
      consignedCostEach.set(inv.id, inv.consignmentIn.agreedPrice);
    }
  }
  const costOfGoodsSold = saleCostSplit(
    parsed.items.map((line) => ({
      quantity: line.quantity,
      consignedCostEach: consignedCostEach.get(line.inventoryItemId) ?? null,
      inventoryItem: { costPrice: inventoryItems.find((i) => i.id === line.inventoryItemId)!.costPrice },
    })),
  );

  // A selected tax rate is always the source of truth for the amount — never
  // trust a client-submitted `tax` number once a rate is picked, or a staff
  // member could alter it via devtools even though the form auto-computes it.
  let taxPercent: number | null = null;
  let taxAccountId: string | null = null;
  if (parsed.taxRateId) {
    const taxRate = await db.taxRate.findFirst({ where: { id: parsed.taxRateId, enabled: true } });
    if (!taxRate) throw new SaleRefused("That tax rate isn't available.");
    taxPercent = taxRate.rate;
    taxAccountId = taxRate.accountId;
  }

  const foreign = parsed.currency !== session.currency;
  const exchangeRate = await checkedRate(session, parsed.currency, parsed.exchangeRate, parsed.rateConfirmed);
  const money = saleMoney({
    lines: parsed.items,
    discount: parsed.discount,
    taxPercent,
    tax: parsed.tax,
    paid: parsed.amountPaid,
    currency: parsed.currency,
    book: session.currency,
    rate: exchangeRate,
  });
  if (foreign && money.charged.paid > money.charged.total) {
    throw new SaleRefused(`The amount paid is more than the total (${formatMoney(money.charged.total, parsed.currency)}).`);
  }
  const { subtotal, discount, tax, total, paid: amountPaid } = money.books;
  const paymentStatus = money.status;

  const saleBusinessId = await requireCurrentBusinessId();
  const sale = await db.$transaction(async (tx) => {
    const invoiceNumber = await nextInvoiceNumber(tx, saleBusinessId);
    const customerId = newBuyer ? await saveBuyer(tx, newBuyer, parsed.branchId, saleBusinessId) : parsed.customerId || null;
    const created = await tx.sale.create({
      data: {
        invoiceNumber,
        customerId,
        boothId: booth?.id ?? null,
        branchId: parsed.branchId,
        brandId: parsed.brandId || null,
        staffId: session.staffId,
        subtotal,
        discount,
        tax,
        taxRateId: parsed.taxRateId || null,
        total,
        amountPaid,
        paymentStatus,
        paymentMethod: parsed.paymentMethod,
        notes: parsed.notes,
        businessId: saleBusinessId,
        ...(foreign
          ? {
              currency: parsed.currency,
              exchangeRate,
              discountInCurrency: money.charged.discount,
              taxInCurrency: money.charged.tax,
              totalInCurrency: money.charged.total,
              paidInCurrency: money.charged.paid,
            }
          : {}),
        items: {
          create: parsed.items.map((line, i) => ({
            inventoryItemId: line.inventoryItemId,
            quantity: line.quantity,
            priceEach: money.linePricesInBooks[i],
            priceInCurrency: foreign ? line.priceEach : null,
            consignedCostEach: consignedCostEach.get(line.inventoryItemId) ?? null,
            businessId: saleBusinessId,
          })),
        },
        // The payment log's first row — every later top-up (see
        // recordSalePayment) is recorded the same way, so the log is always
        // the complete history, not just what happened after the sale.
        payments: amountPaid > 0
          ? {
              create: {
                amount: amountPaid,
                ...(foreign ? { currency: parsed.currency, amountInCurrency: money.charged.paid, exchangeRate } : {}),
                method: parsed.paymentMethod,
                recordedById: session.staffId,
                businessId: saleBusinessId,
              },
            }
          : undefined,
      },
    });

    if (whatsappOrderId) {
      // Guarded update, same pattern as the inventory decrement below: only
      // succeeds if this WhatsApp order is still PENDING at this exact
      // moment, so two staff reviewing the same message can never both
      // convert it into two separate sales.
      const linked = await tx.whatsAppInboundOrder.updateMany({
        where: { id: whatsappOrderId, status: "PENDING" },
        data: { status: "CONVERTED", saleId: created.id, reviewedById: session.staffId, reviewedAt: new Date() },
      });
      if (linked.count !== 1) {
        throw new SaleRefused("This WhatsApp order was already recorded as a sale — check Sales before recording it again.");
      }
    }

    if (marketOrder) {
      const linked = await tx.marketOrder.updateMany({
        where: { id: marketOrder.id, saleId: null, status: { in: ["ACCEPTED", "SENT", "RECEIVED"] } },
        data: { saleId: created.id, stockTakenAt: new Date() },
      });
      if (linked.count !== 1) throw new SaleRefused("This marketplace order was cancelled, or somebody has just written its invoice.");
      if (keptItemId) await tx.inventoryItem.updateMany({ where: { id: keptItemId, status: "RESERVED" }, data: { status: soldFrom } });
    }

    if (shopifyOrder) {
      const linked = await tx.shopifyOrder.updateMany({
        where: { ...waitingOrders(saleBusinessId), id: shopifyOrder.id },
        data: { saleId: created.id, okState: moneyState(shopifyOrder) },
      });
      if (linked.count !== 1) throw new SaleRefused("This Shopify order was cancelled, or somebody has just written its invoice.");
    }

    const finalQuantities: Record<string, number> = {};
    for (const [index, line] of parsed.items.entries()) {
      const inv = inventoryItems.find((i) => i.id === line.inventoryItemId)!;
      // Atomic, guarded decrement: only succeeds if the row still has enough
      // stock *at the moment of this update*, so two concurrent sales can
      // never both succeed in selling the last unit.
      const result = await tx.inventoryItem.updateMany({
        where: {
          id: inv.id,
          branchId: parsed.branchId,
          status: soldFrom,
          quantity: { gte: line.quantity },
        },
        data: { quantity: { decrement: line.quantity } },
      });
      if (result.count !== 1) {
        throw new SaleRefused(`Not enough stock for ${inv.name} — someone else may have just sold it.`);
      }
      const updated = await tx.inventoryItem.findUniqueOrThrow({ where: { id: inv.id } });
      // Nothing left in the shop: SOLD — unless pieces of this line are still out on a memo.
      if (updated.quantity <= 0) {
        await syncItemStatusAfterMemo(tx, inv.id);
        if (booth) await markSoldAtBooth(tx, booth.id, inv.id);
      }
      finalQuantities[inv.id] = updated.quantity;
      await recordMovement(tx, {
        itemId: inv.id,
        type: "SOLD",
        holder: { type: "CUSTOMER", name: customerName ?? "Walk-in customer", customerId },
        quantity: line.quantity,
        amount: round2(money.linePricesInBooks[index] * line.quantity),
        source: { type: "SALE", id: created.id, ref: created.invoiceNumber },
        note: booth ? `Sold at the booth ${booth.name}` : null,
        staffId: session.staffId,
      });
    }

    // Of several, the ones left may all be promised to other marketplace buyers.
    if (keptItemId) await settlePiece(tx as Prisma.TransactionClient, keptItemId);

    await tx.ledgerEntry.create({
      data: {
        branchId: parsed.branchId,
        type: "INCOME",
        amount: total,
        description: `Sale ${created.invoiceNumber}`,
        saleId: created.id,
        businessId: saleBusinessId,
      },
    });

    await postSaleJournalEntry(
      session,
      { id: created.id, invoiceNumber: created.invoiceNumber, branchId: parsed.branchId, total, amountPaid, tax, taxAccountId },
      costOfGoodsSold,
      tx,
    );

    await earnRewardsForSale(customerId, created.id, total, tx);

    return { created, finalQuantities };
  });

  const toNotify = await db.staff.findMany({
    where: {
      active: true,
      OR: [{ branchId: parsed.branchId, role: "MANAGER" }, { role: { in: COMPANY_WIDE_ROLES } }],
    },
  });
  await Promise.all(
    toNotify
      .filter((a) => a.id !== session.staffId)
      .map((a) =>
        notifyStaff(
          a.id,
          "SALE_CREATED",
          "New sale recorded",
          `${session.name} recorded ${sale.created.invoiceNumber} for a total of ${formatMoney(money.charged.total, parsed.currency)}.`,
          `/sales/${sale.created.id}`,
        ),
      ),
  );

  for (const line of parsed.items) {
    const inv = inventoryItems.find((i) => i.id === line.inventoryItemId)!;
    const remaining = sale.finalQuantities[inv.id];
    if (remaining <= inv.lowStockAt) {
      await Promise.all(
        toNotify
          .filter((a) => a.id !== session.staffId)
          .map((a) =>
            notifyStaff(
              a.id,
              "LOW_STOCK",
              "Low stock alert",
              `${inv.name} (${inv.sku}) is down to ${remaining} unit${remaining === 1 ? "" : "s"}.`,
              `/inventory/${inv.id}`,
            ),
          ),
      );
    }
  }

  if (whatsappOrderId) revalidatePath("/whatsapp-orders");
  if (marketOrder) revalidatePath("/market-orders", "layout");
  if (shopifyOrder) revalidatePath("/shopify-orders", "layout");
  return { id: sale.created.id, invoiceNumber: sale.created.invoiceNumber, charged: formatMoney(money.charged.total, parsed.currency) };
}

/** Name and phone typed for a buyer who isn't in the customer list yet; null when no name was typed. */
function newBuyerFrom(formData: FormData): { name: string; phone: string | null } | null {
  const name = String(formData.get("newCustomerName") ?? "").trim().slice(0, 120);
  const phone = String(formData.get("newCustomerPhone") ?? "").trim().slice(0, 40);
  if (!name) {
    if (phone) throw new SaleRefused("Type the buyer's name, or clear the phone number.");
    return null;
  }
  if (name.length < 2) throw new SaleRefused("Type the buyer's full name.");
  return { name, phone: phone || null };
}

/** The same name and phone typed twice is the same person, not a second customer. */
async function saveBuyer(tx: TxClient, buyer: { name: string; phone: string | null }, branchId: string, businessId: string): Promise<string> {
  if (buyer.phone) {
    const sameName = await tx.customer.findMany({ where: { branchId, name: { equals: buyer.name, mode: "insensitive" }, phone: { not: null } }, select: { id: true, phone: true } });
    const known = sameName.find((c) => normalizePhone(c.phone!) === normalizePhone(buyer.phone!));
    if (known) return known.id;
  }
  return (await tx.customer.create({ data: { ...buyer, branchId, businessId } })).id;
}

export type BoothSaleResult = { ok: true; saleId: string; invoiceNumber: string; charged: string } | { error: string };

/** A sale at a show booth: same records as any sale, but the screen stays open for the next customer. */
export async function createBoothSale(boothId: string, formData: FormData): Promise<BoothSaleResult> {
  try {
    const sale = await recordSale(formData, boothId);
    revalidatePath(`/inventory/booths/${boothId}`);
    return { ok: true, saleId: sale.id, invoiceNumber: sale.invoiceNumber, charged: sale.charged };
  } catch (err) {
    if (err instanceof SaleRefused) return { error: err.message };
    throw err;
  }
}

/** Opens the new invoice, or says why the sale can't be recorded as typed. */
export async function createSale(formData: FormData): Promise<{ error: string }> {
  let saleId: string;
  try {
    saleId = (await recordSale(formData)).id;
  } catch (err) {
    if (err instanceof SaleRefused) return { error: err.message };
    throw err;
  }
  redirect(`/sales/${saleId}`);
}

/**
 * Voids and deletes a sale: Owner deletes immediately, Admin can only request
 * it pending Owner approval. Voiding restores the sold stock and removes the
 * ledger income entry before the sale row itself is deleted.
 */
export async function deleteSalePermanently(saleId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canDeleteOrRequest(session.roles)) throw new Error("Forbidden");

  const sale = await db.sale.findFirst({ where: { id: saleId, ...branchScope(session) } });
  if (!sale) throw new Error("Forbidden");

  const reason = String(formData.get("reason") || "").trim() || undefined;
  const result = await initiateDeletion(session, "SALE", saleId, sale.invoiceNumber, reason);
  revalidatePath("/sales");
  revalidatePath(`/sales/${saleId}`);
  return result;
}

const saleEditSchema = z.object({
  customerId: z.string().optional(),
  brandId: z.string().optional(),
  discount: z.coerce.number().min(0),
  amountPaid: z.coerce.number().min(0),
  paymentMethod: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY", "OTHER"]),
  notes: z.string().optional(),
});

/**
 * Edits a sale's customer/brand/discount/payment details — never its items
 * or subtotal, which stay tied to the inventory that was actually sold.
 * Owner's edit applies immediately and recomputes total/payment status
 * (and the linked ledger entry) to match; anyone else's is a pending
 * request an Owner must approve first.
 */
export async function updateSale(saleId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canDeleteOrRequest(session.roles)) throw new Error("Forbidden");
  const sale = await db.sale.findFirst({ where: { id: saleId, ...branchScope(session) } });
  if (!sale) throw new Error("Forbidden");

  const parsed = saleEditSchema.parse({
    customerId: formData.get("customerId") || undefined,
    brandId: formData.get("brandId") || undefined,
    discount: formData.get("discount") || 0,
    amountPaid: formData.get("amountPaid") || 0,
    paymentMethod: formData.get("paymentMethod"),
    notes: formData.get("notes") || undefined,
  });

  // The form shows, and sends, the figures on the invoice — in the invoice's own currency.
  const foreign = sale.currency !== null;
  const shown = foreign ? asCurrency(sale.currency) : session.currency;
  const before = foreign ? { discount: sale.discountInCurrency ?? 0, paid: sale.paidInCurrency ?? 0 } : { discount: sale.discount, paid: sale.amountPaid };
  const changeNotes: string[] = [];
  if (parsed.discount !== before.discount) changeNotes.push(`Discount: ${formatMoney(before.discount, shown)} → ${formatMoney(parsed.discount, shown)}`);
  if (parsed.amountPaid !== before.paid) changeNotes.push(`Amount paid: ${formatMoney(before.paid, shown)} → ${formatMoney(parsed.amountPaid, shown)}`);
  if (parsed.paymentMethod !== sale.paymentMethod) changeNotes.push(`Payment method: ${sale.paymentMethod} → ${parsed.paymentMethod}`);
  const fieldSummary = changeNotes.length > 0 ? changeNotes.join("; ") : "Updated sale details";

  await initiateEdit(session, "SALE", saleId, sale.invoiceNumber, fieldSummary, {
    customerId: parsed.customerId ?? null,
    brandId: parsed.brandId ?? null,
    ...(foreign ? { discountInCurrency: parsed.discount, paidInCurrency: parsed.amountPaid } : { discount: parsed.discount, amountPaid: parsed.amountPaid }),
    paymentMethod: parsed.paymentMethod,
    notes: parsed.notes ?? null,
  });
  revalidatePath(`/sales/${saleId}`);
  revalidatePath("/sales");
  revalidatePath("/edit-requests");
}

const recordPaymentSchema = z.object({
  amount: z.coerce.number().positive(),
  method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY", "OTHER"]),
  reference: z.string().optional(),
  /** Which money came in. Left out = the invoice's currency. */
  currency: z.enum(CURRENCY_CODES).optional(),
  exchangeRate: z.coerce.number().optional(),
});

/**
 * Logs one actual payment received against a sale — e.g. a customer paying
 * off the rest of a layaway/installment piece on a later visit. Unlike
 * updateSale's "Amount paid" field (a correction, approval-gated for
 * non-Owners), this is routine day-to-day work: any sale-recording role can
 * log one immediately, and it always adds to the running total rather than
 * overwriting it, with a full history underneath (see SalePayment).
 */
export async function recordSalePayment(saleId: string, formData: FormData): Promise<{ error: string } | { ok: true }> {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) throw new Error("Forbidden");

  const parsed = recordPaymentSchema.safeParse({
    amount: formData.get("amount"),
    method: formData.get("method"),
    reference: formData.get("reference") || undefined,
    currency: formData.get("currency") || undefined,
    exchangeRate: formData.get("exchangeRate") || undefined,
  });
  if (!parsed.success) return { error: "Type the amount received." };
  const input = parsed.data;

  try {
    await db.$transaction(async (tx) => {
      // Locked first: two people logging a payment at once must not both start from the same balance.
      await tx.$queryRaw`SELECT "id" FROM "Sale" WHERE "id" = ${saleId} FOR UPDATE`;
      const sale = await tx.sale.findFirst({
        where: { id: saleId, ...branchScope(session) },
        include: { items: { include: { inventoryItem: true } } },
      });
      if (!sale) throw new Error("Forbidden");

      const book = session.currency;
      const open = { ...sale, currency: sale.currency ? asCurrency(sale.currency) : null };
      const owed = outstandingOf(open, book);
      const currency = input.currency ?? owed.currency;
      // The one foreign currency in this payment — the money's own, or the invoice's when the money is in the books' currency.
      const foreign = currency !== book ? currency : open.currency;
      const rate = foreign ? await checkedRate(session, foreign, input.exchangeRate ?? 0, formData.get("rateConfirmed") === "on") : 1;
      const effect = paymentEffect(open, book, { currency, amount: input.amount, rate });
      if (!effect) throw new SaleRefused(`This invoice is in ${owed.currency}. Record the payment in ${owed.currency} or ${book}.`);

      const settles = effect.settledInCurrency ?? effect.settledInBooks;
      // Cash in another currency rarely comes out to the cent, so a hair over clears the balance.
      const allowance = currency === owed.currency ? 0.01 : owed.amount * 0.01;
      if (settles > owed.amount + allowance) {
        throw new SaleRefused(`That's more than the outstanding balance (${formatMoney(owed.amount, owed.currency)}).`);
      }

      const amountPaid = effect.clears ? sale.total : round2(sale.amountPaid + effect.settledInBooks);
      // A sale in the books' currency cleared with a little too much foreign cash: the extra is exchange, not sale.
      const extra = effect.settledInCurrency === null && effect.clears && currency !== book ? round2(effect.settledInBooks - (sale.total - sale.amountPaid)) : 0;
      const exchangeDifference = round2(sale.exchangeDifference + effect.exchangeDifference + extra);
      const paymentStatus = effect.clears ? "PAID" : "PARTIAL";
      const taxAccountId = sale.taxRateId ? ((await tx.taxRate.findUnique({ where: { id: sale.taxRateId } }))?.accountId ?? null) : null;

      await tx.salePayment.create({
        data: {
          saleId: sale.id,
          amount: round2(effect.settledInBooks - extra),
          ...(effect.received ? { currency: effect.received.currency, amountInCurrency: effect.received.amount, exchangeRate: effect.received.rate } : {}),
          method: input.method,
          reference: input.reference,
          recordedById: session.staffId,
          businessId: sale.businessId,
        },
      });
      await tx.sale.update({
        where: { id: sale.id },
        data: {
          amountPaid,
          paymentStatus,
          exchangeDifference,
          ...(effect.settledInCurrency !== null
            ? { paidInCurrency: effect.clears ? sale.totalInCurrency : round2((sale.paidInCurrency ?? 0) + effect.settledInCurrency) }
            : {}),
        },
      });
      await repostSaleJournalEntry(
        session,
        { id: sale.id, invoiceNumber: sale.invoiceNumber, branchId: sale.branchId, total: sale.total, amountPaid, tax: sale.tax, taxAccountId, exchangeDifference },
        saleCostSplit(sale.items),
        tx,
      );
    });
  } catch (err) {
    if (err instanceof SaleRefused) return { error: err.message };
    throw err;
  }

  revalidatePath(`/sales/${saleId}`);
  return { ok: true };
}

const installmentSchema = z.object({
  dueDate: z.coerce.date(),
  amount: z.coerce.number().positive(),
  note: z.string().optional(),
});

/** Purely a reference schedule for staff/customer (e.g. a layaway plan) — see SaleInstallment's doc comment. Doesn't itself move any money. */
export async function addSaleInstallment(saleId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) throw new Error("Forbidden");

  const sale = await db.sale.findFirst({ where: { id: saleId, ...branchScope(session) } });
  if (!sale) throw new Error("Forbidden");

  const parsed = installmentSchema.parse({
    dueDate: formData.get("dueDate"),
    amount: formData.get("amount"),
    note: formData.get("note") || undefined,
  });

  await db.saleInstallment.create({
    data: {
      saleId: sale.id,
      dueDate: parsed.dueDate,
      amount: round2(parsed.amount),
      note: parsed.note,
      businessId: sale.businessId,
    },
  });
  revalidatePath(`/sales/${saleId}`);
}

export async function removeSaleInstallment(installmentId: string) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) throw new Error("Forbidden");

  const installment = await db.saleInstallment.findFirst({ where: { id: installmentId, sale: branchScope(session) } });
  if (!installment) throw new Error("Forbidden");

  await db.saleInstallment.delete({ where: { id: installmentId } });
  revalidatePath(`/sales/${installment.saleId}`);
}
