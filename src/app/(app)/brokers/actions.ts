"use server";

import crypto from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect, type SessionPayload } from "@/lib/auth";
import { branchScope, canManageBrokers, isCompanyWide } from "@/lib/rbac";
import { notifyStaff } from "@/lib/notifications";
import { initiateEdit } from "@/lib/editRequests";
import { initiateDeletion } from "@/lib/deletion";
import { formatMoney, round2 } from "@/lib/utils";
import { asCurrency } from "@/lib/currency";
import { generateBrokerStatementXlsx, brokerStatementEmailHtml } from "@/lib/brokerStatement";
import { sendEmail } from "@/lib/email";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { recordMovement } from "@/lib/stockMovements";
import { logActivity } from "@/lib/activityLog";
import { checkMemoSettle, memoOutstanding, type MemoSettleLine } from "@/lib/memoMath";
import { nextInvoiceNumber } from "@/lib/invoiceNumbers";
import { memoHolder, memoPartyName, recordMemoSale, syncItemStatusAfterMemo, syncMemoStatus, type MemoSoldLine } from "@/lib/memoSales";
import { CustodyError, toActionError, type ActionResult } from "@/lib/custodyJobs";

function emptyToUndefined(value: FormDataEntryValue | null) {
  if (value === null) return undefined;
  const s = String(value);
  return s === "" ? undefined : s;
}

async function otherAdmins(session: SessionPayload) {
  return db.staff.findMany({
    where: {
      active: true,
      id: { not: session.staffId },
      role: { in: ["OWNER", "ADMIN"] },
    },
  });
}

/** Rebuilds and emails a broker's full statement (every memo item they've ever been issued). */
async function sendBrokerStatement(brokerId: string) {
  const broker = await db.broker.findUniqueOrThrow({ where: { id: brokerId } });
  if (!broker.email) return;

  const items = await db.brokerMemoItem.findMany({
    where: { memo: { brokerId } },
    include: { memo: true, inventoryItem: true },
    orderBy: { memo: { issuedAt: "desc" } },
  });

  const rows = items.map((item) => ({
    memoNumber: item.memo.memoNumber,
    issuedAt: item.memo.issuedAt,
    sku: item.inventoryItem.sku,
    itemName: item.inventoryItem.name,
    category: item.inventoryItem.category.replace("_", " "),
    quantity: item.quantity,
    returnedQuantity: item.returnedQuantity,
    soldQuantity: item.soldQuantity,
    valueEach: item.valueEach,
  }));

  const totalOutstandingValue = round2(rows.reduce((sum, r) => sum + memoOutstanding(r) * r.valueEach, 0));

  const business = await db.business.findUniqueOrThrow({ where: { id: broker.businessId }, select: { name: true, currency: true } });
  const issuer = { name: business.name, currency: asCurrency(business.currency) };
  const xlsx = await generateBrokerStatementXlsx(issuer, broker.name, rows);

  await sendEmail({
    to: broker.email,
    subject: `Your ${business.name} memo statement — ${broker.name}`,
    html: brokerStatementEmailHtml(issuer, broker.name, totalOutstandingValue),
    attachment: { filename: `${broker.name.replace(/\s+/g, "-")}-statement.xlsx`, content: xlsx },
  });
}

const brokerSchema = z.object({
  name: z.string().min(2),
  company: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
  branchId: z.string().min(1),
});

export async function createBroker(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageBrokers(session.roles)) throw new Error("Forbidden");

  const branchId = isCompanyWide(session.roles)
    ? String(formData.get("branchId"))
    : session.branchId ?? String(formData.get("branchId"));

  const parsed = brokerSchema.parse({
    name: formData.get("name"),
    company: emptyToUndefined(formData.get("company")),
    email: emptyToUndefined(formData.get("email")),
    phone: emptyToUndefined(formData.get("phone")),
    address: emptyToUndefined(formData.get("address")),
    notes: emptyToUndefined(formData.get("notes")),
    branchId,
  });

  await db.broker.create({ data: { ...parsed, createdById: session.staffId, businessId: await requireCurrentBusinessId() } });
  revalidatePath("/brokers");
}

/** Owner's edit applies immediately; anyone else's is a pending request an Owner must approve first. */
export async function updateBroker(brokerId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageBrokers(session.roles)) throw new Error("Forbidden");

  const broker = await db.broker.findFirst({ where: { id: brokerId, ...branchScope(session) } });
  if (!broker) throw new Error("Forbidden");

  const parsed = brokerSchema.omit({ branchId: true }).parse({
    name: formData.get("name"),
    company: emptyToUndefined(formData.get("company")),
    email: emptyToUndefined(formData.get("email")),
    phone: emptyToUndefined(formData.get("phone")),
    address: emptyToUndefined(formData.get("address")),
    notes: emptyToUndefined(formData.get("notes")),
  });

  await initiateEdit(session, "BROKER", brokerId, broker.name, "Updated broker contact details", { ...parsed });
  revalidatePath("/brokers");
  revalidatePath(`/brokers/${brokerId}`);
  revalidatePath("/edit-requests");
}

/** Owner deletes immediately; Admin can only request it, pending Owner approval. Refused if the broker has any memo history. */
export async function deleteBrokerPermanently(brokerId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageBrokers(session.roles)) throw new Error("Forbidden");

  const broker = await db.broker.findFirst({ where: { id: brokerId, ...branchScope(session) } });
  if (!broker) throw new Error("Forbidden");

  const reason = String(formData.get("reason") || "").trim() || undefined;
  const result = await initiateDeletion(session, "BROKER", brokerId, broker.name, reason);
  revalidatePath("/brokers");
  revalidatePath("/deletion-requests");
  return result;
}

const memoLineSchema = z.object({
  inventoryItemId: z.string().min(1),
  quantity: z.coerce.number().int().min(1),
  valueEach: z.coerce.number().min(0),
});

const memoSchema = z.object({
  // A memo goes to a broker, or straight to a buyer (an existing customer) — never both.
  recipient: z.enum(["BROKER", "CUSTOMER"]),
  brokerId: z.string().min(1).optional(),
  customerId: z.string().min(1).optional(),
  branchId: z.string().min(1),
  expectedReturnAt: z.coerce.date().optional(),
  notes: z.string().optional(),
  items: z.array(memoLineSchema).min(1),
});

function memoNumber() {
  const random = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `MEMO-${Date.now().toString(36).toUpperCase()}-${random}`;
}

export async function createMemo(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageBrokers(session.roles)) throw new Error("Forbidden");

  const branchId = isCompanyWide(session.roles)
    ? String(formData.get("branchId"))
    : session.branchId ?? String(formData.get("branchId"));

  const rawItems = JSON.parse(String(formData.get("itemsJson") || "[]"));

  const recipient = formData.get("recipient") === "CUSTOMER" ? "CUSTOMER" : "BROKER";
  const parsed = memoSchema.parse({
    recipient,
    brokerId: recipient === "BROKER" ? formData.get("brokerId") || undefined : undefined,
    customerId: recipient === "CUSTOMER" ? formData.get("customerId") || undefined : undefined,
    branchId,
    expectedReturnAt: formData.get("expectedReturnAt") || undefined,
    notes: emptyToUndefined(formData.get("notes")),
    items: rawItems,
  });

  const itemIds = parsed.items.map((i) => i.inventoryItemId);
  if (new Set(itemIds).size !== itemIds.length) {
    throw new Error("The same item appears more than once on this memo — combine it into a single line.");
  }

  const broker =
    parsed.recipient === "BROKER"
      ? await db.broker.findFirst({ where: { id: parsed.brokerId ?? "", branchId: parsed.branchId } })
      : null;
  if (parsed.recipient === "BROKER" && !broker) throw new Error("That broker does not belong to this branch.");
  const buyer =
    parsed.recipient === "CUSTOMER"
      ? await db.customer.findFirst({ where: { id: parsed.customerId ?? "", branchId: parsed.branchId } })
      : null;
  if (parsed.recipient === "CUSTOMER" && !buyer) throw new Error("That customer does not belong to this branch.");
  const party = { brokerId: broker?.id ?? null, customerId: buyer?.id ?? null, broker, customer: buyer };

  const inventoryItems = await db.inventoryItem.findMany({
    where: { id: { in: itemIds }, branchId: parsed.branchId, status: "IN_STOCK" },
  });
  for (const line of parsed.items) {
    const inv = inventoryItems.find((i) => i.id === line.inventoryItemId);
    if (!inv) throw new Error("One of the selected items is no longer available in this branch.");
    if (inv.quantity < line.quantity) throw new Error(`Not enough stock of ${inv.name} to issue on memo.`);
  }

  const memoBusinessId = await requireCurrentBusinessId();
  await db.$transaction(async (tx) => {
    const memo = await tx.brokerMemo.create({
      data: {
        memoNumber: memoNumber(),
        brokerId: party.brokerId,
        customerId: party.customerId,
        branchId: parsed.branchId,
        expectedReturnAt: parsed.expectedReturnAt,
        notes: parsed.notes,
        createdById: session.staffId,
        businessId: memoBusinessId,
        items: {
          create: parsed.items.map((line) => ({
            inventoryItemId: line.inventoryItemId,
            quantity: line.quantity,
            valueEach: line.valueEach,
            businessId: memoBusinessId,
          })),
        },
      },
    });

    for (const line of parsed.items) {
      const result = await tx.inventoryItem.updateMany({
        where: {
          id: line.inventoryItemId,
          branchId: parsed.branchId,
          status: "IN_STOCK",
          quantity: { gte: line.quantity },
        },
        data: { quantity: { decrement: line.quantity } },
      });
      if (result.count !== 1) {
        throw new Error("Not enough stock — someone else may have just taken it.");
      }
      await syncItemStatusAfterMemo(tx, line.inventoryItemId);
      await recordMovement(tx, {
        itemId: line.inventoryItemId,
        type: "MEMO_OUT",
        holder: memoHolder(party),
        quantity: line.quantity,
        amount: round2(line.valueEach * line.quantity),
        source: { type: "BROKER_MEMO", id: memo.id, ref: memo.memoNumber },
        staffId: session.staffId,
      });
    }

    return memo;
  });

  const admins = await otherAdmins(session);
  await Promise.all(
    admins.map((a) =>
      notifyStaff(
        a.id,
        "SYSTEM",
        buyer ? "New memo issued to a buyer" : "New broker memo issued",
        `${session.name} issued a memo to ${memoPartyName(party)}.`,
        buyer ? "/brokers/buyers" : "/brokers",
      ),
    ),
  );
  await logActivity(session, {
    action: "CREATE",
    entityType: "BROKER_MEMO",
    entityLabel: memoPartyName(party),
    summary: `Issued a memo of ${parsed.items.reduce((n, l) => n + l.quantity, 0)} piece(s) to ${buyer ? "buyer" : "broker"} ${memoPartyName(party)}`,
  });

  if (broker) await sendBrokerStatement(broker.id).catch((err) => console.error("Failed to email broker statement:", err));
  if (buyer) revalidatePath("/brokers/buyers");

  revalidatePath("/brokers");
  revalidatePath("/inventory");
}

const editRequestSchema = z.object({
  itemReturns: z.array(
    z.object({
      memoItemId: z.string().min(1),
      returnQuantity: z.coerce.number().int().min(0).default(0),
      soldQuantity: z.coerce.number().int().min(0).default(0),
      soldPriceEach: z.coerce.number().min(0).optional(),
    }),
  ),
  saleAmountPaid: z.coerce.number().min(0).optional(),
  salePaymentMethod: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY", "OTHER"]).optional(),
  notesChange: z.string().optional(),
  reason: z.string().optional(),
});

type MemoWithItems = Awaited<
  ReturnType<typeof db.brokerMemo.findFirstOrThrow<{ include: { items: true; broker: true; customer: true } }>>
>;
type SalePayment = { amountPaid: number; method: "CASH" | "CARD" | "BANK_TRANSFER" | "MOBILE_MONEY" | "OTHER" };

/** Where a memo's own page lives: the broker's page, or the buyers' memo page. */
function memoPath(memo: { brokerId: string | null }) {
  return memo.brokerId ? `/brokers/${memo.brokerId}` : "/brokers/buyers";
}

/**
 * The actual mutation behind an approved (or Owner-immediate) memo change —
 * shared by requestMemoEdit's Owner path and reviewMemoEditRequest's approval
 * path, so they can never drift apart. Pieces either come back (stock in the
 * shop again) or are kept and paid for (one Sale for the whole batch).
 * Everything is re-checked against the rows as they are now, inside the
 * transaction: a request approved late can't return or sell a piece twice.
 */
async function applyMemoEditChanges(
  memo: MemoWithItems,
  changes: MemoSettleLine[],
  notesChange: string | undefined,
  session: SessionPayload,
  payment: SalePayment,
) {
  const businessId = await requireCurrentBusinessId();
  const sale = await db.$transaction(async (tx) => {
    const invoiceNumber = changes.some((c) => (c.soldQuantity ?? 0) > 0) ? await nextInvoiceNumber(tx, businessId) : null;
    const sold: MemoSoldLine[] = [];
    for (const change of changes) {
      const returnQuantity = change.returnQuantity ?? 0;
      const soldQuantity = change.soldQuantity ?? 0;
      if (returnQuantity <= 0 && soldQuantity <= 0) continue;
      const item = await tx.brokerMemoItem.findFirst({ where: { id: change.memoItemId, memoId: memo.id } });
      if (!item) throw new CustodyError("That item is not on this memo.");
      const problem = checkMemoSettle(item, { returnQuantity, soldQuantity });
      if (problem) throw new CustodyError(problem);

      await tx.brokerMemoItem.update({
        where: { id: item.id },
        data: { returnedQuantity: { increment: returnQuantity }, soldQuantity: { increment: soldQuantity } },
      });

      if (returnQuantity > 0) {
        const invItem = await tx.inventoryItem.update({
          where: { id: item.inventoryItemId },
          data: { quantity: { increment: returnQuantity } },
        });
        await recordMovement(tx, {
          itemId: item.inventoryItemId,
          type: "MEMO_RETURNED",
          holder: { type: "SHOP", branchId: invItem.branchId },
          quantity: returnQuantity,
          source: { type: "BROKER_MEMO", id: memo.id, ref: memo.memoNumber },
          note: `Returned by ${memoPartyName(memo)}`,
          staffId: session.staffId,
        });
      }
      if (soldQuantity > 0) {
        sold.push({
          memoItemId: item.id,
          inventoryItemId: item.inventoryItemId,
          quantity: soldQuantity,
          priceEach: round2(change.soldPriceEach ?? item.valueEach),
        });
      }
    }

    const created = await recordMemoSale(tx, session, memo, sold, { amountPaid: payment.amountPaid, method: payment.method }, businessId, invoiceNumber);

    const touched = new Set(changes.map((c) => memo.items.find((i) => i.id === c.memoItemId)?.inventoryItemId).filter(Boolean) as string[]);
    await syncMemoStatus(tx, memo.id);
    for (const itemId of touched) await syncItemStatusAfterMemo(tx, itemId);
    if (notesChange !== undefined) await tx.brokerMemo.update({ where: { id: memo.id }, data: { notes: notesChange } });
    return created;
  });

  if (memo.brokerId) {
    await sendBrokerStatement(memo.brokerId).catch((err) => console.error("Failed to email broker statement:", err));
  }
  return sale;
}

/**
 * Records pieces coming back and/or being sold on a memo. Owner's change
 * applies immediately, same convention as initiateEdit/initiateDeletion
 * elsewhere — Admin's still goes to a pending request a different
 * Owner/Admin must approve.
 */
export async function requestMemoEdit(memoId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  try {
    if (!canManageBrokers(session.roles)) throw new CustodyError("You don't have permission to change memos.");

    const memo = await db.brokerMemo.findFirst({
      where: { id: memoId, ...branchScope(session) },
      include: { items: true, broker: true, customer: true },
    });
    if (!memo) throw new CustodyError("This memo isn't in your branch, or no longer exists.");

    let rawReturns: unknown = [];
    try {
      rawReturns = JSON.parse(String(formData.get("itemReturnsJson") || "[]"));
    } catch {
      throw new CustodyError("The quantities couldn't be read. Reload the page and try again.");
    }
    const result = editRequestSchema.safeParse({
      itemReturns: rawReturns,
      saleAmountPaid: formData.get("saleAmountPaid") || undefined,
      salePaymentMethod: formData.get("salePaymentMethod") || undefined,
      notesChange: emptyToUndefined(formData.get("notesChange")),
      reason: emptyToUndefined(formData.get("reason")),
    });
    if (!result.success) throw new CustodyError("Check the quantities and prices — they must be numbers, zero or more.");
    const parsed = result.data;

    for (const r of parsed.itemReturns) {
      const item = memo.items.find((i) => i.id === r.memoItemId);
      if (!item) throw new CustodyError("That item is not on this memo.");
      const problem = checkMemoSettle(item, r);
      if (problem) throw new CustodyError(problem);
    }

    const returned = parsed.itemReturns.reduce((n, r) => n + r.returnQuantity, 0);
    const sold = parsed.itemReturns.reduce((n, r) => n + r.soldQuantity, 0);
    if (returned + sold === 0 && parsed.notesChange === undefined) throw new CustodyError("Nothing to change — enter how many came back or were sold.");

    const pendingAlready = await db.brokerMemoEditRequest.findFirst({ where: { memoId, status: "PENDING" }, select: { id: true } });
    if (pendingAlready) throw new CustodyError("A change to this memo is already waiting for approval. Approve or reject it first.");

    const soldValue = round2(
      parsed.itemReturns.reduce((n, r) => {
        const item = memo.items.find((i) => i.id === r.memoItemId)!;
        return n + r.soldQuantity * (r.soldPriceEach ?? item.valueEach);
      }, 0),
    );
    if ((parsed.saleAmountPaid ?? 0) > soldValue + 0.01) {
      throw new CustodyError(`The amount paid can't be more than the sale total (${formatMoney(soldValue, session.currency)}).`);
    }
    const payment: SalePayment = { amountPaid: parsed.saleAmountPaid ?? 0, method: parsed.salePaymentMethod ?? "CASH" };
    const what = [returned > 0 ? `${returned} returned` : null, sold > 0 ? `${sold} sold` : null].filter(Boolean).join(", ") || "note changed";

    if (session.roles.includes("OWNER")) {
      const sale = await applyMemoEditChanges(memo, parsed.itemReturns, parsed.notesChange, session, payment);
      await logActivity(session, {
        action: "UPDATE",
        entityType: "BROKER_MEMO",
        entityId: memo.id,
        entityLabel: memo.memoNumber,
        summary: `Memo ${memo.memoNumber} (${memoPartyName(memo)}): ${what}`,
      });
      revalidatePath(memoPath(memo));
      revalidatePath("/inventory");
      return { ok: true, message: sale ? `Saved. Sale ${sale.invoiceNumber} was recorded for the sold pieces.` : "Saved." };
    }

    await db.brokerMemoEditRequest.create({
      data: {
        memoId,
        itemReturns: parsed.itemReturns,
        saleAmountPaid: sold > 0 ? payment.amountPaid : null,
        salePaymentMethod: sold > 0 ? payment.method : null,
        notesChange: parsed.notesChange,
        reason: parsed.reason,
        requestedById: session.staffId,
        businessId: await requireCurrentBusinessId(),
      },
    });

    const admins = await otherAdmins(session);
    await Promise.all(
      admins.map((a) =>
        notifyStaff(
          a.id,
          "MEMO_EDIT_REQUESTED",
          "Memo edit needs approval",
          `${session.name} proposed a change to ${memo.memoNumber} (${memoPartyName(memo)}): ${what}.`,
          memoPath(memo),
        ),
      ),
    );
    await logActivity(session, {
      action: "REQUEST",
      entityType: "BROKER_MEMO",
      entityId: memo.id,
      entityLabel: memo.memoNumber,
      summary: `Asked for approval on memo ${memo.memoNumber} (${memoPartyName(memo)}): ${what}`,
    });

    revalidatePath(memoPath(memo));
    return { ok: true, message: "Sent for approval — another Owner or Admin has to approve it before stock changes." };
  } catch (err) {
    return toActionError(err);
  }
}

const decisionSchema = z.enum(["APPROVED", "REJECTED"]);

export async function reviewMemoEditRequest(requestId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageBrokers(session.roles)) throw new Error("Forbidden");

  const request = await db.brokerMemoEditRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: { memo: { include: { items: true, broker: true, customer: true } } },
  });
  if (!isCompanyWide(session.roles) && request.memo.branchId !== session.branchId) throw new Error("Forbidden");
  if (request.status !== "PENDING") throw new Error("This request has already been reviewed.");
  if (request.requestedById === session.staffId) {
    throw new Error("You can't approve or reject your own request — ask another Owner/Admin to review it.");
  }

  const decision = decisionSchema.parse(formData.get("decision"));

  if (decision === "REJECTED") {
    await db.brokerMemoEditRequest.update({
      where: { id: requestId },
      data: { status: "REJECTED", reviewedById: session.staffId, reviewedAt: new Date() },
    });
  } else {
    const changes = request.itemReturns as MemoSettleLine[];
    await applyMemoEditChanges(request.memo, changes, request.notesChange ?? undefined, session, {
      amountPaid: request.saleAmountPaid ?? 0,
      method: request.salePaymentMethod ?? "CASH",
    });
    await db.brokerMemoEditRequest.update({
      where: { id: requestId },
      data: { status: "APPROVED", reviewedById: session.staffId, reviewedAt: new Date() },
    });
  }
  await logActivity(session, {
    action: decision === "APPROVED" ? "APPROVE" : "REJECT",
    entityType: "BROKER_MEMO",
    entityId: request.memoId,
    entityLabel: request.memo.memoNumber,
    summary: `${decision === "APPROVED" ? "Approved" : "Rejected"} a change to memo ${request.memo.memoNumber} (${memoPartyName(request.memo)})`,
  });

  await notifyStaff(
    request.requestedById,
    "MEMO_EDIT_DECIDED",
    `Memo edit ${decision.toLowerCase()}`,
    `${session.name} ${decision === "APPROVED" ? "approved" : "rejected"} your proposed change to ${request.memo.memoNumber}.`,
    memoPath(request.memo),
  );

  revalidatePath(memoPath(request.memo));
  revalidatePath("/inventory");
}

export async function resendBrokerStatement(brokerId: string, _formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageBrokers(session.roles)) throw new Error("Forbidden");

  const broker = await db.broker.findFirst({ where: { id: brokerId, ...branchScope(session) } });
  if (!broker) throw new Error("Forbidden");
  if (!broker.email) throw new Error("This broker has no email address on file.");

  await sendBrokerStatement(brokerId);
}
