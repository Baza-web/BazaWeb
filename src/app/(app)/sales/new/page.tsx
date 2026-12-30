import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { branchScope, canRecordSale, isCompanyWide } from "@/lib/rbac";
import { SaleForm, type ShopifyOrderForSale } from "@/components/SaleForm";
import { asCurrency, askingPrice } from "@/lib/currency";
import { ratesForBusiness } from "@/lib/exchangeRates";
import { rateNumbers } from "@/lib/rateMath";
import { paidState, payMethod, saleFrom, saleNotes } from "@/lib/shopifyOrderRules";
import { finderFor, linesOf, linkOf, orderToSell } from "@/lib/shopifyOrders";
import { formatDate, formatMoney } from "@/lib/utils";

export default async function NewSalePage({
  searchParams,
}: {
  searchParams: Promise<{ whatsappOrderId?: string; marketOrderId?: string; shopifyOrderId?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const { whatsappOrderId, marketOrderId, shopifyOrderId } = await searchParams;
  const order = marketOrderId ? await db.marketOrder.findFirst({ where: { id: marketOrderId, saleId: null, status: { in: ["ACCEPTED", "SENT", "RECEIVED"] } }, include: { item: { select: { branchId: true } } } }) : null;
  const shopify = shopifyOrderId ? await orderToSell(session, shopifyOrderId) : null;
  if (shopifyOrderId && !shopify) {
    return (
      <div className="max-w-3xl space-y-4">
        <h1 className="page-title">New sale</h1>
        <div className="card space-y-3 text-sm text-stone-700">
          <p>This Shopify order has its invoice already, was put aside or was cancelled.</p>
          <Link href="/shopify-orders" className="btn-secondary min-h-[44px]">
            Back to Shopify orders
          </Link>
        </div>
      </div>
    );
  }
  const scope = branchScope(session);
  const defaultBranchId = session.branchId ?? "";

  const [inventory, customers, branches, brands, taxRates, rateTable] = await Promise.all([
    db.inventoryItem.findMany({
      where: { ...scope, quantity: { gt: 0 }, ...(order?.itemId ? { OR: [{ status: "IN_STOCK" }, { id: order.itemId, status: "RESERVED" }] } : { status: "IN_STOCK" }) },
      orderBy: { name: "asc" },
    }),
    db.customer.findMany({ where: scope, orderBy: { name: "asc" }, select: { id: true, name: true, branchId: true } }),
    isCompanyWide(session.roles) ? db.branch.findMany({ orderBy: { name: "asc" } }) : Promise.resolve([]),
    db.brand.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.taxRate.findMany({ where: { enabled: true }, orderBy: { name: "asc" }, select: { id: true, name: true, rate: true } }),
    ratesForBusiness(session.businessId, session.currency),
  ]);

  let shopifyOrder: ShopifyOrderForSale | undefined;
  if (shopify) {
    const currency = asCurrency(shopify.currency);
    const lines = linesOf(shopify);
    const [find, link] = await Promise.all([finderFor(session.businessId, [shopify]), linkOf(session.businessId)]);
    const start = saleFrom({ lines, pieces: shopify.pieces, currency }, find);
    // The form sells from one branch at a time: pieces of another one are named, not left out in silence.
    const branchId = !isCompanyWide(session.roles) ? defaultBranchId : (start.branchId ?? link?.branchId ?? defaultBranchId);
    const here = new Set(inventory.filter((i) => i.branchId === branchId).map((i) => i.id));
    const elsewhere = lines.filter((l) => start.lines.some((s) => s.inventoryItemId === find(l)?.id && !here.has(s.inventoryItemId)));
    const paid = paidState(shopify);
    shopifyOrder = {
      id: shopify.id,
      name: shopify.name,
      fromMarket: shopify.fromMarket,
      lines: start.lines.filter((l) => here.has(l.inventoryItemId)),
      missing: [
        ...start.troubles.map(({ line, why }) => ({ title: [line.title, line.choice].filter(Boolean).join(", "), quantity: line.quantity, price: line.paidEach, why })),
        ...elsewhere.map((line) => ({ title: [line.title, line.choice].filter(Boolean).join(", "), quantity: line.quantity, price: line.paidEach, why: "in another branch" })),
      ],
      pieces: shopify.pieces,
      discount: start.discount,
      tax: shopify.tax,
      paid,
      paidSoFar: Math.min(Math.max(shopify.received - shopify.refunded, 0), shopify.pieces + shopify.tax),
      paymentMethod: payMethod(shopify.payWays),
      payWays: shopify.payWays.join(", "),
      currency,
      branchId,
      brandId: start.brandId,
      buyer: shopify.buyerName,
      phone: shopify.buyerPhone,
      delivery: shopify.delivery > 0 ? formatMoney(shopify.delivery, currency) : null,
      notes: saleNotes({ name: shopify.name, lines, fromMarket: shopify.fromMarket, delivery: shopify.delivery > 0 ? formatMoney(shopify.delivery, currency) : null }),
    };
  }

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="page-title">New sale</h1>
      <SaleForm
        inventory={inventory.map((i) => ({
          id: i.id,
          sku: i.sku,
          name: i.name,
          sellingPrice: i.sellingPrice,
          price: askingPrice(i, session.currency),
          quantity: i.quantity,
          branchId: i.branchId,
        }))}
        customers={customers}
        branches={branches}
        showBranchSelect={isCompanyWide(session.roles)}
        defaultBranchId={defaultBranchId}
        brands={brands}
        taxRates={taxRates}
        whatsappOrderId={whatsappOrderId}
        marketOrder={
          order?.item && order.itemId
            ? {
                id: order.id,
                number: order.number,
                itemId: order.itemId,
                branchId: order.item.branchId,
                amount: order.amount,
                currency: asCurrency(order.currency),
                paid: Boolean(order.paidAt),
                buyer: order.buyerName,
                phone: `+${order.buyerPhone}`,
                delivery: order.deliveryCost ? formatMoney(order.deliveryCost, asCurrency(order.currency)) : null,
              }
            : undefined
        }
        shopifyOrder={shopifyOrder}
        rates={rateNumbers(rateTable)}
        ratesFrom={rateTable.day ? formatDate(rateTable.day) : null}
      />
    </div>
  );
}
