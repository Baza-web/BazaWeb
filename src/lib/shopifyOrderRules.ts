import { roundMoney, type CurrencyCode } from "./currency";
import { round2 } from "./utils";

/**
 * What a Shopify order means for the books: which pieces, how much, how it was
 * paid. Pure, so that it can be tested without a store. The reading and saving
 * is in src/lib/shopifyOrders.ts.
 */

export type OrderLine = {
  /** Numbers only, as ShopifyStone and this page compare them. Null when the product was deleted in Shopify. */
  productId: string | null;
  variantId: string | null;
  sku: string;
  title: string;
  /** "Rose Gold"; empty when it comes in one way only. */
  choice: string;
  /** What the buyer asked for: the name on it, the ring size. */
  wishes: string[];
  quantity: number;
  /** Before and after discounts, for one. */
  price: number;
  paidEach: number;
};

type Bag = { shopMoney: { amount: string; currencyCode: string } } | null;
type Pair = { key: string; value: string | null };
type Person = { name: string | null; phone: string | null } | null;

/** One order as Shopify's Admin API gives it (the query is in shopifyOrders.ts). */
export type RawOrder = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  test: boolean;
  tags: string[];
  taxesIncluded: boolean;
  paymentGatewayNames: string[];
  note: string | null;
  customAttributes: Pair[];
  currentTotalPriceSet: Bag;
  currentSubtotalPriceSet: Bag;
  currentShippingPriceSet: Bag;
  currentTotalTaxSet: Bag;
  totalReceivedSet: Bag;
  totalRefundedSet: Bag;
  phone?: string | null;
  shippingAddress?: Person;
  billingAddress?: Person;
  lineItems: {
    nodes: {
      title: string;
      variantTitle: string | null;
      sku: string | null;
      currentQuantity: number;
      originalUnitPriceSet: Bag;
      discountedUnitPriceAfterAllDiscountsSet: Bag;
      customAttributes: Pair[];
      product: { id: string } | null;
      variant: { id: string } | null;
    }[];
  };
};

export type OrderData = {
  shopifyId: string;
  name: string;
  orderedAt: Date;
  currency: string;
  total: number;
  pieces: number;
  delivery: number;
  tax: number;
  received: number;
  refunded: number;
  cancelledAt: Date | null;
  payWays: string[];
  fromMarket: boolean;
  buyerName: string | null;
  buyerPhone: string | null;
  note: string | null;
  lines: OrderLine[];
};

const amount = (bag: Bag) => round2(Number(bag?.shopMoney.amount ?? 0) || 0);
/** "gid://shopify/Product/123" and "123" are the same. */
export const idNumber = (id: string | null | undefined) => id?.match(/(\d+)\s*$/)?.[1] ?? null;
const words = (text: string | null | undefined, most: number) => text?.replace(/\s+/g, " ").trim().slice(0, most) || null;

/** Null for one that is nobody's sale here: a test order, or the payment for another seller's piece on the marketplace (src/lib/checkoutStore.ts tags those). */
export function readOrder(raw: RawOrder): OrderData | null {
  if (raw.test || raw.tags.some((t) => /^gemlog-\d+$/.test(t))) return null;
  const lines = raw.lineItems.nodes
    .filter((l) => l.currentQuantity > 0)
    .map((l) => ({
      productId: idNumber(l.product?.id),
      variantId: idNumber(l.variant?.id),
      sku: words(l.sku, 100) ?? "",
      title: words(l.title, 200) ?? "Unnamed piece",
      choice: l.variantTitle && l.variantTitle !== "Default Title" ? words(l.variantTitle, 100)! : "",
      // A key that starts with "_" is a note between apps, which Shopify hides from people too.
      wishes: l.customAttributes.flatMap((a) => (a.value?.trim() && !a.key.startsWith("_") ? [`${words(a.key, 60)}: ${words(a.value, 200)}`] : [])).slice(0, 10),
      quantity: l.currentQuantity,
      price: amount(l.originalUnitPriceSet),
      paidEach: amount(l.discountedUnitPriceAfterAllDiscountsSet),
    }));
  return {
    shopifyId: raw.id,
    name: words(raw.name, 40) ?? "without a number",
    orderedAt: new Date(raw.createdAt),
    currency: raw.currentTotalPriceSet?.shopMoney.currencyCode ?? "",
    total: amount(raw.currentTotalPriceSet),
    pieces: amount(raw.currentSubtotalPriceSet),
    delivery: amount(raw.currentShippingPriceSet),
    tax: raw.taxesIncluded ? 0 : amount(raw.currentTotalTaxSet),
    received: amount(raw.totalReceivedSet),
    refunded: amount(raw.totalRefundedSet),
    // Everything came back: the same as cancelled, there is nothing to sell any more.
    cancelledAt: raw.cancelledAt ? new Date(raw.cancelledAt) : lines.length === 0 ? new Date(raw.updatedAt) : null,
    payWays: raw.paymentGatewayNames.flatMap((g) => words(g, 80) ?? []),
    fromMarket: raw.customAttributes.some((a) => a.key === "Bought through" && a.value === "GemLog Marketplace"),
    buyerName: words(raw.shippingAddress?.name, 120) ?? words(raw.billingAddress?.name, 120),
    buyerPhone: words(raw.shippingAddress?.phone, 40) ?? words(raw.phone, 40) ?? words(raw.billingAddress?.phone, 40),
    note: words(raw.note, 500),
    lines,
  };
}

type Money = { total: number; received: number; refunded: number; cancelledAt: Date | null };

export const paidState = (o: Money): "PAID" | "PARTIAL" | "UNPAID" => {
  const has = round2(o.received - o.refunded);
  return has >= o.total ? "PAID" : has > 0 ? "PARTIAL" : "UNPAID";
};

/** Compared with ShopifyOrder.okState: different = its money changed after the invoice. */
export const moneyState = (o: Money) => [o.cancelledAt ? "cancelled" : "open", o.received.toFixed(2), o.refunded.toFixed(2)].join(" ");

/** What to do on the invoice. `was` = the okState it is compared with. */
export function whatChanged(o: Money, was: string): string {
  const [open, , refunded] = was.split(" ");
  if (o.refunded > Number(refunded ?? 0)) return "Money went back to the buyer in Shopify after the invoice was written. If the piece came back too, delete the invoice; otherwise correct it.";
  if (o.cancelledAt && open !== "cancelled") return "It was cancelled in Shopify after the invoice was written. If nothing was sold, delete the invoice: the piece then goes back into stock.";
  return "Shopify has received money since the invoice was written. Write the payment on the invoice, if it isn't there yet.";
}

/** The nearest of our own ways to pay. Whoever writes the invoice sees it and can change it. */
export function payMethod(ways: string[]): "CASH" | "CARD" | "BANK_TRANSFER" | "OTHER" {
  const all = ways.join(" ").toLowerCase();
  if (/cash|cod\b/.test(all)) return "CASH";
  if (/koko|mintpay|pay ?later/.test(all)) return "OTHER";
  if (/card|onepay|visa|master|shopify.payments|payhere/.test(all)) return "CARD";
  if (/bank|transfer|deposit/.test(all)) return "BANK_TRANSFER";
  return "OTHER";
}

/** A piece in the stock list, as far as an order needs it. */
export type StockPiece = { id: string; sku: string; branchId: string; brandId: string | null; status: string; quantity: number };

/** Finds the piece of a line: the exact one Shopify's collections brought in, else the same stock code. */
export function pieceFinder(stones: { productId: string; variantId: string; item: StockPiece | null }[], bySku: StockPiece[]) {
  const byVariant = new Map(stones.flatMap((s) => (s.item ? [[idNumber(s.variantId) ?? s.variantId, s.item] as const] : [])));
  const skus = new Map(bySku.map((i) => [i.sku.toLowerCase(), i]));
  return (line: OrderLine): StockPiece | null =>
    (line.variantId && byVariant.get(line.variantId)) ||
    // Jewellery in several metals is one piece here, kept under the product's own number.
    (line.productId && byVariant.get(line.productId)) ||
    (line.sku && skus.get(line.sku.toLowerCase())) ||
    null;
}

export type Trouble = { line: OrderLine; why: string };
export type SaleStart = {
  lines: { inventoryItemId: string; quantity: number; priceEach: number }[];
  troubles: Trouble[];
  discount: number;
  branchId: string | null;
  brandId: string | null;
};

/** Why a piece can't go on an invoice as it is; null when it can. */
export function pieceTrouble(piece: StockPiece | null, quantity: number): string | null {
  if (!piece) return "not in your stock list";
  if (piece.status === "SOLD" || piece.quantity < 1) return `${piece.sku} is sold already, perhaps typed in by hand`;
  if (piece.status !== "IN_STOCK") return `${piece.sku} isn't in the shop now: it is kept for somebody or out`;
  if (piece.quantity < quantity) return `only ${piece.quantity} of ${piece.sku} in stock`;
  return null;
}

/** The invoice as the order says it. Lines that can't be on it yet are given back with the reason. */
export function saleFrom(order: { lines: OrderLine[]; pieces: number; currency: CurrencyCode }, find: (line: OrderLine) => StockPiece | null): SaleStart {
  const round = (n: number) => roundMoney(n, order.currency);
  const wanted = new Map<string, number>();
  for (const l of order.lines) {
    const piece = find(l);
    if (piece) wanted.set(piece.id, (wanted.get(piece.id) ?? 0) + l.quantity);
  }
  const on = new Map<string, { piece: StockPiece; quantity: number; full: number; paid: number }>();
  const troubles: Trouble[] = [];
  for (const line of order.lines) {
    const piece = find(line);
    const why = pieceTrouble(piece, piece ? wanted.get(piece.id)! : line.quantity);
    if (why || !piece) {
      troubles.push({ line, why: why ?? "" });
      continue;
    }
    // Two metals of the same product are one piece here, so one line: a sale has each piece once.
    const had = on.get(piece.id) ?? { piece, quantity: 0, full: 0, paid: 0 };
    on.set(piece.id, { piece, quantity: had.quantity + line.quantity, full: had.full + line.price * line.quantity, paid: had.paid + line.paidEach * line.quantity });
  }
  // A price is in whole cents. Two metals at different prices rarely divide evenly: the cent too much is part of the discount.
  const rows = [...on.values()].map((r) => ({ ...r, each: Math.ceil((r.full / r.quantity) * 100 - 1e-6) / 100 }));
  const full = rows.reduce((sum, r) => sum + round(r.each * r.quantity), 0);
  // The order's own total for its pieces, when all are here: Shopify rounds the price of one, not of the order.
  const paid = troubles.length === 0 ? order.pieces : rows.reduce((sum, r) => sum + r.paid, 0);
  const same = <T,>(values: T[]) => (values.length > 0 && values.every((v) => v === values[0]) ? values[0]! : null);
  return {
    lines: rows.map((r) => ({ inventoryItemId: r.piece.id, quantity: r.quantity, priceEach: r.each })),
    troubles,
    discount: Math.max(round(full - paid), 0),
    branchId: same(rows.map((r) => r.piece.branchId)),
    brandId: same(rows.map((r) => r.piece.brandId)),
  };
}

/** What stays readable on the invoice. */
export function saleNotes(order: { name: string; lines: OrderLine[]; fromMarket: boolean; delivery: string | null }): string {
  const wishes = order.lines.flatMap((l) => (l.choice || l.wishes.length > 0 ? [`${[l.title, l.choice].filter(Boolean).join(", ")}${l.wishes.length > 0 ? ` (${l.wishes.join("; ")})` : ""}`] : []));
  return [`Shopify order ${order.name}${order.fromMarket ? ", bought on the marketplace" : ""}${order.delivery ? `, delivery ${order.delivery}, not in this total` : ""}`, ...wishes].join("\n").slice(0, 1500);
}
