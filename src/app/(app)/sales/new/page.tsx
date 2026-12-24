import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { branchScope, canRecordSale, isCompanyWide } from "@/lib/rbac";
import { SaleForm } from "@/components/SaleForm";
import { askingPrice } from "@/lib/currency";
import { ratesForBusiness } from "@/lib/exchangeRates";
import { rateNumbers } from "@/lib/rateMath";
import { formatDate } from "@/lib/utils";

export default async function NewSalePage({
  searchParams,
}: {
  searchParams: Promise<{ whatsappOrderId?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const { whatsappOrderId } = await searchParams;
  const scope = branchScope(session);
  const defaultBranchId = session.branchId ?? "";

  const [inventory, customers, branches, brands, taxRates, rateTable] = await Promise.all([
    db.inventoryItem.findMany({
      where: { ...scope, status: "IN_STOCK", quantity: { gt: 0 } },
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
        rates={rateNumbers(rateTable)}
        ratesFrom={rateTable.day ? formatDate(rateTable.day) : null}
      />
    </div>
  );
}
