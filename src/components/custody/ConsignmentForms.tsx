"use client";

import { useId } from "react";
import { Feedback, FIELD, useCustodyAction, type FormAction } from "./CustodyForms";

/** Mark an in-stock item as held on consignment from a supplier. */
export function ConsignmentInForm({
  action,
  suppliers,
  today,
  canEnterPrice,
  pieces,
}: {
  action: FormAction;
  suppliers: { id: string; name: string }[];
  today: string;
  canEnterPrice: boolean;
  pieces: number;
}) {
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  return (
    <form action={(fd) => run(fd)} className="space-y-3">
      <p className="text-sm text-stone-600">
        Use this when the stone belongs to a supplier and is only left with you to sell. It stays sellable, but it is kept out of your own
        stock value, and the agreed price becomes owed to the supplier when it sells.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`${id}-supplier`}>
            Supplier who owns it <span aria-hidden="true">*</span>
          </label>
          <select id={`${id}-supplier`} name="supplierId" className={FIELD} required defaultValue="">
            <option value="" disabled>
              Choose a supplier
            </option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor={`${id}-in`}>
            Date received <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-in`} name="receivedAt" type="date" required defaultValue={today} max={today} className={FIELD} />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-by`}>
            Return by (optional)
          </label>
          <input id={`${id}-by`} name="returnBy" type="date" className={FIELD} />
        </div>
        {canEnterPrice ? (
          <div className="sm:col-span-2">
            <label className="label" htmlFor={`${id}-price`}>
              Agreed price{pieces > 1 ? " per piece" : ""}
            </label>
            <input id={`${id}-price`} name="agreedPrice" type="number" inputMode="decimal" step="0.01" min="0" className={FIELD} aria-describedby={`${id}-price-help`} />
            <p id={`${id}-price-help`} className="mt-1 text-xs text-stone-500">
              What you pay the supplier if it sells. You can enter it later, but the stone can&apos;t be sold until you do.
            </p>
          </div>
        ) : (
          <p className="text-xs text-stone-500 sm:col-span-2">
            The agreed price is entered by the Owner, an Admin or the Accountant. Until then the stone can&apos;t be sold.
          </p>
        )}
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`${id}-note`}>
            Note (optional)
          </label>
          <input id={`${id}-note`} name="note" className={FIELD} maxLength={300} />
        </div>
      </div>
      <Feedback error={error} done={done} />
      <button type="submit" disabled={pending} className="btn-primary min-h-[44px] w-full disabled:opacity-50 sm:w-auto">
        {pending ? "Saving…" : "Save as held on consignment"}
      </button>
    </form>
  );
}

export function ConsignmentTermsForm({
  action,
  canEnterPrice,
  agreedPrice,
  returnBy,
  note,
  pieces,
}: {
  action: FormAction;
  canEnterPrice: boolean;
  agreedPrice: number | null;
  returnBy: string;
  note: string;
  pieces: number;
}) {
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  return (
    <form action={(fd) => run(fd)} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {canEnterPrice && (
          <div>
            <label className="label" htmlFor={`${id}-price`}>
              Agreed price{pieces > 1 ? " per piece" : ""}
            </label>
            <input
              id={`${id}-price`}
              name="agreedPrice"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              defaultValue={agreedPrice ?? ""}
              className={FIELD}
            />
          </div>
        )}
        <div>
          <label className="label" htmlFor={`${id}-by`}>
            Return by (optional)
          </label>
          <input id={`${id}-by`} name="returnBy" type="date" defaultValue={returnBy} className={FIELD} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`${id}-note`}>
            Note (optional)
          </label>
          <input id={`${id}-note`} name="note" defaultValue={note} className={FIELD} maxLength={300} />
        </div>
      </div>
      <Feedback error={error} done={done} />
      <button type="submit" disabled={pending} className="btn-primary min-h-[44px] w-full disabled:opacity-50 sm:w-auto">
        {pending ? "Saving…" : "Save terms"}
      </button>
    </form>
  );
}

/** Hand the unsold stone back to its owner — asks first, because it takes the stone out of stock. */
export function ReturnToOwnerForm({ action, today, supplierName, sku }: { action: FormAction; today: string; supplierName: string; sku: string }) {
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  return (
    <form
      action={(fd) => {
        if (!window.confirm(`Return ${sku} to ${supplierName}? It will leave your stock. Its history is kept.`)) return;
        run(fd);
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${id}-date`}>
            Date returned <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-date`} name="returnedAt" type="date" required defaultValue={today} max={today} className={FIELD} />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-note`}>
            Note (optional)
          </label>
          <input id={`${id}-note`} name="note" className={FIELD} maxLength={300} placeholder="Who collected it, receipt no." />
        </div>
      </div>
      <Feedback error={error} done={done} />
      <button type="submit" disabled={pending} className="btn-danger min-h-[44px] w-full disabled:opacity-50 sm:w-auto">
        {pending ? "Working…" : `Return to ${supplierName}`}
      </button>
    </form>
  );
}

export function SupplierPaymentForm({ action, today, stillOwed, supplierName }: { action: FormAction; today: string; stillOwed: number; supplierName: string }) {
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  return (
    <form
      action={(fd) => {
        if (!window.confirm(`Record a payment of ${fd.get("amount")} to ${supplierName}?`)) return;
        run(fd);
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${id}-amount`}>
            Amount paid <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-amount`} name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={stillOwed} required defaultValue={stillOwed} className={FIELD} />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-date`}>
            Date paid <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-date`} name="paidAt" type="date" required defaultValue={today} max={today} className={FIELD} />
        </div>
      </div>
      <Feedback error={error} done={done} />
      <button type="submit" disabled={pending} className="btn-primary min-h-[44px] w-full disabled:opacity-50 sm:w-auto">
        {pending ? "Saving…" : "Record payment"}
      </button>
    </form>
  );
}
