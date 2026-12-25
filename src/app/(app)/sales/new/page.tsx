import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { branchScope, canRecordSale, isCompanyWide } from "@/lib/rbac";
import { SaleForm } from "@/components/SaleForm";
import { asCurrency, askingPrice } from "@/lib/currency";
import { ratesForBusiness } from "@/lib/exchangeRates";
import { rateNumbers } from "@/lib/rateMath";
import { formatDate, formatMoney } from "@/lib/utils";

export default async function NewSalePage({
  searchParams,
}: {
  searchParams: Promise<{ whatsappOrderId?: string; marketOrderId?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const { whatsappOrderId, marketOrderId } = await searchParams;
  const order = marketOrderId ? await db.marketOrder.findFirst({ where: { id: marketOrderId, saleId: null, status: { in: ["ACCEPTED", "SENT", "RECEIVED"] } }, include: { item: { select: { branchId: true } } } }) : null;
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
        rates={rateNumbers(rateTable)}
        ratesFrom={rateTable.day ? formatDate(rateTable.day) : null}
      />
    </div>
  );
}
