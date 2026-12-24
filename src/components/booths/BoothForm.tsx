"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Feedback } from "@/components/custody/CustodyForms";
import { useCurrency } from "@/components/CurrencyProvider";
import { CURRENCY_CODES, CURRENCY_NAMES } from "@/lib/currency";

type Result = { ok: true; id?: string; message?: string } | { error: string };
export type BoothValues = { name: string; place: string | null; currency: string; startsOn: string; endsOn: string; notes: string | null };

/** Opening a booth, and correcting its details while it is open. */
export function BoothForm({ action, branches, values }: { action: (data: FormData) => Promise<Result>; branches: { id: string; name: string }[]; values?: BoothValues }) {
  const router = useRouter();
  const book = useCurrency();
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    setDone(null);
    startSaving(async () => {
      try {
        const result = await action(data);
        if ("error" in result) return setError(result.error);
        if (result.id) return router.push(`/inventory/booths/${result.id}/take`);
        setDone(result.message ?? "Saved.");
        router.refresh();
      } catch {
        setError("Couldn't reach the server. Check your connection and try again.");
      }
    });
  }

  const field = "input min-h-[44px] text-base sm:text-sm";
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="booth-name">
            Name of the show
          </label>
          <input id="booth-name" name="name" className={field} required maxLength={80} defaultValue={values?.name} placeholder="Bangkok Gems & Jewelry Fair" />
        </div>
        <div>
          <label className="label" htmlFor="booth-place">
            Place and booth number (optional)
          </label>
          <input id="booth-place" name="place" className={field} maxLength={120} defaultValue={values?.place ?? ""} placeholder="Hall 3, booth K12" />
        </div>
        <div>
          <label className="label" htmlFor="booth-currency">
            Currency customers pay in there
          </label>
          <select id="booth-currency" name="currency" className={field} defaultValue={values?.currency ?? book} aria-describedby="booth-currency-help">
            {CURRENCY_CODES.map((c) => (
              <option key={c} value={c}>
                {c} — {CURRENCY_NAMES[c]}
              </option>
            ))}
          </select>
          <p id="booth-currency-help" className="mt-1 text-xs text-stone-500">
            You can still choose another one for a single sale.
          </p>
        </div>
        {branches.length > 1 && (
          <div>
            <label className="label" htmlFor="booth-branch">
              Stones come from
            </label>
            <select id="booth-branch" name="branchId" className={field}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {branches.length === 1 && <input type="hidden" name="branchId" value={branches[0].id} />}
        <div className="grid grid-cols-2 gap-3 sm:col-span-2">
          <div>
            <label className="label" htmlFor="booth-from">
              First day (optional)
            </label>
            <input id="booth-from" name="startsOn" type="date" className={field} defaultValue={values?.startsOn} />
          </div>
          <div>
            <label className="label" htmlFor="booth-to">
              Last day (optional)
            </label>
            <input id="booth-to" name="endsOn" type="date" className={field} defaultValue={values?.endsOn} />
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="booth-notes">
            Notes (optional)
          </label>
          <textarea id="booth-notes" name="notes" rows={2} className="input text-base sm:text-sm" maxLength={500} defaultValue={values?.notes ?? ""} />
        </div>
      </div>
      <Feedback error={error} done={done} />
      <button type="submit" className="btn-primary min-h-[44px]" disabled={saving}>
        {saving ? "Saving…" : values ? "Save" : "Open booth and choose stones"}
      </button>
    </form>
  );
}
