import Link from "next/link";
import type { ItemStatus } from "@prisma/client";
import { HandHeart, ArrowUDownLeft, PencilSimple, Money, WarningCircle, CheckCircle } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import type { ActiveSession } from "@/lib/auth";
import { canManageInventory, canViewCost, isCompanyWide } from "@/lib/rbac";
import { dayInputValue } from "@/lib/custodyLabels";
import { consignmentOwedForItem } from "@/lib/consignmentIn";
import { formatDate, formatMoney, round2 } from "@/lib/utils";
import { markConsignmentIn, payConsignmentSupplier, returnConsignmentToOwner, updateConsignmentIn } from "@/app/(app)/inventory/consignment/actions";
import { ActionDisclosure } from "./CustodyForms";
import { ConsignmentInForm, ConsignmentTermsForm, ReturnToOwnerForm, SupplierPaymentForm } from "./ConsignmentForms";

type Item = { id: string; sku: string; status: ItemStatus; quantity: number; branchId: string };

/**
 * Consignment IN on the item page: whose stone this is, the terms, and what
 * can be done. Everyone who can open the item sees that it belongs to a
 * supplier; the agreed price and what is owed are shown to canViewCost only.
 * The buttons are a convenience — each action re-checks role and branch.
 */
export async function ItemConsignmentIn({ item, session }: { item: Item; session: ActiveSession }) {
  const canManage = canManageInventory(session.roles) && (isCompanyWide(session.roles) || item.branchId === session.branchId);
  const showCost = canViewCost(session.roles);
  const held = await db.consignmentIn.findUnique({ where: { itemId: item.id }, include: { supplier: { select: { name: true } } } });
  const today = dayInputValue();

  if (!held) {
    if (!canManage || item.status !== "IN_STOCK") return null;
    const suppliers = await db.supplier.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
    return (
      <div className="mt-2 print:hidden">
        <ActionDisclosure label="Held on consignment from a supplier" icon={<HandHeart size={16} aria-hidden="true" />}>
          {suppliers.length === 0 ? (
            <p className="text-sm text-stone-600">
              No suppliers yet.{" "}
              <Link href="/purchasing" className="font-medium text-brand-700 underline">
                Add the supplier under Purchasing
              </Link>{" "}
              and come back here.
            </p>
          ) : (
            <ConsignmentInForm action={markConsignmentIn.bind(null, item.id)} suppliers={suppliers} today={today} canEnterPrice={showCost} pieces={item.quantity} />
          )}
        </ActionDisclosure>
      </div>
    );
  }

  const owed = showCost ? await consignmentOwedForItem(db, item.id) : 0;
  const stillOwed = round2(owed - held.paidAmount);
  const returned = !!held.returnedAt;
  const needsPrice = held.agreedPrice === null && !returned && item.status !== "SOLD";

  return (
    <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50/70 p-3" aria-labelledby="held-for-others">
      <h3 id="held-for-others" className="flex items-center gap-2 text-sm font-medium text-ink-900">
        <HandHeart size={16} aria-hidden="true" />
        {returned ? "Was held on consignment" : "Held on consignment"} — belongs to {held.supplier.name}
      </h3>
      <p className="mt-1 text-sm text-stone-600">
        Received {formatDate(held.receivedAt)}
        {held.returnBy && !returned && <> · return by {formatDate(held.returnBy)}</>}
        {returned && held.returnedAt && (
          <>
            {" "}
            · returned {formatDate(held.returnedAt)}
            {held.returnedQuantity && held.returnedQuantity > 1 ? ` (${held.returnedQuantity} pieces)` : ""}
          </>
        )}
      </p>
      {!returned && <p className="text-sm text-stone-600">Not counted in your own stock value.</p>}
      {held.note && <p className="text-sm text-stone-500">{held.note}</p>}
      {held.returnNote && <p className="text-sm text-stone-500">Return note: {held.returnNote}</p>}

      {needsPrice && (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <WarningCircle size={16} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            No agreed price yet, so this stone can&apos;t be sold.{" "}
            {showCost ? "Enter it under “Change terms” below." : "Ask the Owner, an Admin or the Accountant to enter it."}
          </span>
        </p>
      )}

      {showCost && (
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-stone-500">Agreed price{item.quantity > 1 ? " (each)" : ""}</dt>
            <dd className="font-medium text-ink-900">{held.agreedPrice !== null ? formatMoney(held.agreedPrice, session.currency) : "Not entered"}</dd>
          </div>
          <div>
            <dt className="text-xs text-stone-500">Owed for sold pieces</dt>
            <dd className="font-medium text-ink-900">{formatMoney(owed, session.currency)}</dd>
          </div>
          <div>
            <dt className="text-xs text-stone-500">Paid to supplier</dt>
            <dd className="font-medium text-ink-900">{formatMoney(held.paidAmount, session.currency)}</dd>
          </div>
          <div>
            <dt className="text-xs text-stone-500">{stillOwed < 0 ? "Overpaid" : "Still to pay"}</dt>
            <dd className="flex items-center gap-1 font-medium text-ink-900">
              {formatMoney(Math.abs(stillOwed), session.currency)}
              {owed > 0 && stillOwed === 0 && (
                <span className="inline-flex items-center gap-0.5 text-xs font-normal text-emerald-700">
                  <CheckCircle size={13} weight="bold" aria-hidden="true" />
                  Settled
                </span>
              )}
            </dd>
          </div>
        </dl>
      )}

      <div className="mt-3 space-y-2 print:hidden">
        {showCost && stillOwed > 0 && (
          <ActionDisclosure label={`Pay ${held.supplier.name}`} icon={<Money size={16} aria-hidden="true" />}>
            <SupplierPaymentForm action={payConsignmentSupplier.bind(null, item.id)} today={today} stillOwed={stillOwed} supplierName={held.supplier.name} />
          </ActionDisclosure>
        )}
        {!returned && (canManage || showCost) && (
          <ActionDisclosure label="Change terms" icon={<PencilSimple size={16} aria-hidden="true" />}>
            <ConsignmentTermsForm
              action={updateConsignmentIn.bind(null, item.id)}
              canEnterPrice={showCost}
              agreedPrice={held.agreedPrice}
              returnBy={held.returnBy ? dayInputValue(held.returnBy) : ""}
              note={held.note ?? ""}
              pieces={item.quantity}
            />
          </ActionDisclosure>
        )}
        {!returned && canManage && item.status === "IN_STOCK" && (
          <ActionDisclosure label="Return to owner" icon={<ArrowUDownLeft size={16} aria-hidden="true" />} tone="danger">
            <ReturnToOwnerForm action={returnConsignmentToOwner.bind(null, item.id)} today={today} supplierName={held.supplier.name} sku={item.sku} />
          </ActionDisclosure>
        )}
      </div>
    </div>
  );
}
