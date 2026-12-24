"use client";

import { useCurrency } from "@/components/CurrencyProvider";
import { useId, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { checkRecutWeights, recutOutcome } from "@/lib/recutMath";
import { formatMoney } from "@/lib/utils";

export type CustodyActionResult = { ok: true; message?: string } | { error: string };
export type FormAction = (formData: FormData) => Promise<CustodyActionResult>;

/** Runs a custody server action, shows its error next to the form (announced to screen readers), refreshes on success. */
export function useCustodyAction(action: FormAction) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  function run(formData: FormData, onSuccess?: () => void) {
    setError(null);
    setDone(null);
    startTransition(async () => {
      try {
        const result = await action(formData);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        setDone(result.message ?? "Saved.");
        onSuccess?.();
        router.refresh();
      } catch {
        setError("Couldn't reach the server — check your connection and try again. Nothing was saved.");
      }
    });
  }
  return { pending, error, done, run };
}

export function Feedback({ error, done }: { error: string | null; done: string | null }) {
  return (
    <div aria-live="polite">
      {error && (
        <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <WarningCircle size={16} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
      {done && !error && (
        <p className="flex items-start gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <CheckCircle size={16} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{done}</span>
        </p>
      )}
    </div>
  );
}

/** A collapsed-by-default action: the summary is the button, the form opens underneath (no modal to get lost in on a phone). */
export function ActionDisclosure({ label, icon, children, tone = "default" }: { label: string; icon?: ReactNode; children: ReactNode; tone?: "default" | "danger" }) {
  return (
    <details className="group rounded-lg border border-stone-200 open:bg-stone-50/60">
      <summary
        className={`flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium [&::-webkit-details-marker]:hidden ${
          tone === "danger" ? "text-red-700" : "text-brand-800"
        }`}
      >
        {icon}
        {label}
        <span className="ml-auto text-xs font-normal text-stone-500 group-open:hidden">Open</span>
        <span className="ml-auto hidden text-xs font-normal text-stone-500 group-open:inline">Close</span>
      </summary>
      <div className="border-t border-stone-200 p-3">{children}</div>
    </details>
  );
}

export const FIELD = "input min-h-[44px] text-base sm:text-sm";

export function SendToCutterForm({
  action,
  cutters,
  defaultWeight,
  today,
}: {
  action: FormAction;
  cutters: { id: string; name: string }[];
  defaultWeight: number | null;
  today: string;
}) {
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  return (
    <form action={(fd) => run(fd)} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`${id}-cutter`}>
            Cutter <span aria-hidden="true">*</span>
          </label>
          <select id={`${id}-cutter`} name="cutterId" className={FIELD} required defaultValue="">
            <option value="" disabled>
              Choose a cutter
            </option>
            {cutters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor={`${id}-sent`}>
            Date sent <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-sent`} name="sentAt" type="date" className={FIELD} required defaultValue={today} max={today} />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-weight`}>
            Weight sent (ct) <span aria-hidden="true">*</span>
          </label>
          <input
            id={`${id}-weight`}
            name="weightSent"
            type="number"
            inputMode="decimal"
            step="0.001"
            min="0.001"
            className={FIELD}
            required
            defaultValue={defaultWeight ?? ""}
            aria-describedby={`${id}-weight-help`}
          />
          <p id={`${id}-weight-help`} className="mt-1 text-xs text-stone-500">
            Weigh the stone before it leaves.
          </p>
        </div>
        <div>
          <label className="label" htmlFor={`${id}-expected`}>
            Expected back (optional)
          </label>
          <input id={`${id}-expected`} name="expectedReturnAt" type="date" className={FIELD} min={today} />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-note`}>
            Note (optional)
          </label>
          <input id={`${id}-note`} name="note" className={FIELD} maxLength={300} placeholder="e.g. recut to oval, remove window" />
        </div>
      </div>
      <Feedback error={error} done={done} />
      <button type="submit" disabled={pending} className="btn-primary min-h-[44px] w-full disabled:opacity-50 sm:w-auto">
        {pending ? "Sending…" : "Send to cutter"}
      </button>
      <p className="text-xs text-stone-500">The stone can&apos;t be sold while it is with the cutter.</p>
    </form>
  );
}

export function ReceiveFromCutterForm({
  action,
  weightSent,
  today,
  sentDay,
  costBefore,
}: {
  action: FormAction;
  weightSent: number;
  today: string;
  sentDay: string;
  /** Present only for people who may see costs — it switches the fee fields on. */
  costBefore: number | null;
}) {
  const currency = useCurrency();
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  const [weight, setWeight] = useState("");
  const [fee, setFee] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const w = Number(weight);
  const hasWeight = weight.trim() !== "" && Number.isFinite(w) && w > 0;
  const check = hasWeight ? checkRecutWeights(weightSent, w, { confirmed, reason: "typed below" }) : null;
  const heavier = hasWeight && w > weightSent;
  const feeNumber = fee.trim() === "" ? 0 : Number(fee);
  const outcome = hasWeight ? recutOutcome({ weightSent, weightReceived: w, costBefore: costBefore ?? 0, fee: Number.isFinite(feeNumber) ? feeNumber : 0 }) : null;

  return (
    <form action={(fd) => run(fd)} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${id}-date`}>
            Date received <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-date`} name="receivedAt" type="date" className={FIELD} required defaultValue={today} min={sentDay} max={today} />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-weight`}>
            New weight (ct) <span aria-hidden="true">*</span>
          </label>
          <input
            id={`${id}-weight`}
            name="weightReceived"
            type="number"
            inputMode="decimal"
            step="0.001"
            min="0.001"
            className={FIELD}
            required
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            aria-describedby={`${id}-weight-help`}
          />
          <p id={`${id}-weight-help`} className="mt-1 text-xs text-stone-500">
            Sent at {weightSent} ct.
            {outcome && !heavier && (
              <>
                {" "}
                Weight lost: <span className="font-medium text-ink-900">{outcome.weightLost} ct</span> ({outcome.lossPercent}%).
              </>
            )}
          </p>
        </div>
      </div>

      <div>
        <label className="label" htmlFor={`${id}-size`}>
          New measurements (mm)
        </label>
        <input id={`${id}-size`} name="dimensionsMm" className={FIELD} maxLength={40} placeholder="8.10 × 6.50 × 4.20" aria-describedby={`${id}-size-help`} />
        <p id={`${id}-size-help`} className="mt-1 text-xs text-stone-500">
          Left empty, the old measurements are removed: they no longer fit a recut stone.
        </p>
      </div>

      {heavier && (
        <fieldset className="rounded-lg border border-amber-300 bg-amber-50 p-3">
          <legend className="flex items-center gap-1.5 px-1 text-sm font-medium text-amber-900">
            <WarningCircle size={16} weight="bold" aria-hidden="true" />
            Heavier than the weight sent
          </legend>
          <p className="text-sm text-amber-900">
            A recut stone comes back lighter. Check the figure — if {w} ct really is right, confirm it and say why.
          </p>
          <label className="mt-2 flex min-h-[44px] items-center gap-2 text-sm text-amber-900">
            <input type="checkbox" name="overrideConfirmed" className="h-5 w-5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            Yes, record {w} ct even though {weightSent} ct was sent
          </label>
          <label className="label mt-1" htmlFor={`${id}-reason`}>
            Reason <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-reason`} name="overrideReason" className={FIELD} maxLength={300} required={confirmed} placeholder="e.g. the weight sent was typed wrongly" />
        </fieldset>
      )}

      {costBefore !== null ? (
        <fieldset className="grid grid-cols-1 gap-3 rounded-lg border border-stone-200 p-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-medium text-ink-900">Cutter&apos;s fee</legend>
          <div>
            <label className="label" htmlFor={`${id}-fee`}>
              Fee
            </label>
            <input
              id={`${id}-fee`}
              name="fee"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              className={FIELD}
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              aria-describedby={`${id}-fee-help`}
            />
            <p id={`${id}-fee-help`} className="mt-1 text-xs text-stone-500">
              Added to the stone&apos;s cost. Leave empty to enter it later; type 0 if there is no fee.
            </p>
          </div>
          <label className="flex min-h-[44px] items-center gap-2 self-start text-sm sm:mt-6">
            <input type="checkbox" name="feePaid" className="h-5 w-5" />
            Fee already paid to the cutter
          </label>
          {outcome && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:col-span-2">
              <dt className="text-stone-500">Cost now</dt>
              <dd className="text-right tabular-nums">{formatMoney(costBefore, currency)}</dd>
              <dt className="text-stone-500">Cost after fee</dt>
              <dd className="text-right font-medium tabular-nums text-ink-900">{formatMoney(outcome.costAfter, currency)}</dd>
              <dt className="text-stone-500">Cost per carat</dt>
              <dd className="text-right tabular-nums">
                {outcome.costPerCaratBefore !== null ? formatMoney(outcome.costPerCaratBefore, currency) : "—"} →{" "}
                <span className="font-medium text-ink-900">{outcome.costPerCaratAfter !== null ? formatMoney(outcome.costPerCaratAfter, currency) : "—"}</span>
              </dd>
            </dl>
          )}
        </fieldset>
      ) : (
        <p className="rounded-lg border border-stone-200 px-3 py-2 text-sm text-stone-600">
          The cutter&apos;s fee is entered afterwards by an Owner, Admin or Accountant.
        </p>
      )}

      <div>
        <label className="label" htmlFor={`${id}-note`}>
          Note (optional)
        </label>
        <input id={`${id}-note`} name="note" className={FIELD} maxLength={300} placeholder="e.g. recut to oval, small chip removed" />
      </div>

      <Feedback error={error} done={done} />
      <button
        type="submit"
        disabled={pending || (check !== null && !check.ok && !check.needsOverride)}
        className="btn-primary min-h-[44px] w-full disabled:opacity-50 sm:w-auto"
      >
        {pending ? "Saving…" : "Receive back into stock"}
      </button>
    </form>
  );
}

/** Cancel / return actions: an optional note, then an explicit confirmation before anything changes. */
export function ConfirmNoteForm({
  action,
  confirmMessage,
  submitLabel,
  noteLabel = "Reason (optional)",
  help,
}: {
  action: FormAction;
  confirmMessage: string;
  submitLabel: string;
  noteLabel?: string;
  help?: string;
}) {
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  return (
    <form
      action={(fd) => {
        if (!window.confirm(confirmMessage)) return;
        run(fd);
      }}
      className="space-y-3"
    >
      {help && <p className="text-sm text-stone-600">{help}</p>}
      <div>
        <label className="label" htmlFor={`${id}-note`}>
          {noteLabel}
        </label>
        <input id={`${id}-note`} name="note" className={FIELD} maxLength={300} />
      </div>
      <Feedback error={error} done={done} />
      <button type="submit" disabled={pending} className="btn-danger min-h-[44px] w-full disabled:opacity-50 sm:w-auto">
        {pending ? "Working…" : submitLabel}
      </button>
    </form>
  );
}

export function FeeForm({
  action,
  partyWord = "cutter",
  referenceOnly = false,
}: {
  action: FormAction;
  partyWord?: string;
  /** Lab fees: noted on the trip only — no "paid" tick, no cost change. */
  referenceOnly?: boolean;
}) {
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  return (
    <form action={(fd) => run(fd)} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40">
          <label className="label" htmlFor={`${id}-fee`}>
            Fee <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-fee`} name="fee" type="number" inputMode="decimal" step="0.01" min="0" required className={FIELD} />
        </div>
        {!referenceOnly && (
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input type="checkbox" name="feePaid" className="h-5 w-5" />
            Already paid to the {partyWord}
          </label>
        )}
      </div>
      <p className="text-xs text-stone-500">
        {referenceOnly
          ? `Kept on the trip for reference. It is not added to the stone's cost — record the payment to the ${partyWord} as an expense under Accounting. Type 0 if nothing was charged.`
          : "The fee is added to the stone's cost. Type 0 if nothing was charged."}
      </p>
      <Feedback error={error} done={done} />
      <button type="submit" disabled={pending} className="btn-primary min-h-[44px] disabled:opacity-50">
        {pending ? "Saving…" : "Save fee"}
      </button>
    </form>
  );
}

/** One-tap action with a confirmation (mark a fee paid). */
export function ConfirmButton({ action, confirmMessage, label, pendingLabel }: { action: () => Promise<CustodyActionResult>; confirmMessage: string; label: string; pendingLabel: string }) {
  const { pending, error, done, run } = useCustodyAction(() => action());
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (window.confirm(confirmMessage)) run(new FormData());
        }}
        className="btn-secondary min-h-[44px] disabled:opacity-50"
      >
        {pending ? pendingLabel : label}
      </button>
      <Feedback error={error} done={done} />
    </div>
  );
}

/** Add (no `party`) or edit a cutter / lab. */
export function ServicePartyForm({
  action,
  kind,
  party,
}: {
  action: FormAction;
  kind: "CUTTER" | "LAB";
  party?: { id: string; name: string; phone: string | null; notes: string | null; active: boolean };
}) {
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  const [formKey, setFormKey] = useState(0);
  const word = kind === "CUTTER" ? "cutter" : "lab";
  return (
    <form key={formKey} action={(fd) => run(fd, () => !party && setFormKey((k) => k + 1))} className="space-y-3">
      <input type="hidden" name="kind" value={kind} />
      {party && <input type="hidden" name="id" value={party.id} />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${id}-name`}>
            Name <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-name`} name="name" className={FIELD} required minLength={2} maxLength={120} defaultValue={party?.name ?? ""} autoComplete="off" />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-phone`}>
            Phone (optional)
          </label>
          <input id={`${id}-phone`} name="phone" type="tel" inputMode="tel" className={FIELD} maxLength={40} defaultValue={party?.phone ?? ""} autoComplete="off" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`${id}-notes`}>
            Notes (optional)
          </label>
          <input
            id={`${id}-notes`}
            name="notes"
            className={FIELD}
            maxLength={500}
            defaultValue={party?.notes ?? ""}
            placeholder={kind === "CUTTER" ? "e.g. good with sapphires, usually 2 weeks" : "e.g. address, usual turnaround"}
          />
        </div>
      </div>
      {party && (
        <label className="flex min-h-[44px] items-center gap-2 text-sm">
          <input type="checkbox" name="active" className="h-5 w-5" defaultChecked={party.active} />
          Active — untick to stop offering this {word} for new jobs (past jobs keep the name)
        </label>
      )}
      <Feedback error={error} done={done} />
      <button type="submit" disabled={pending} className={`${party ? "btn-secondary" : "btn-primary"} min-h-[44px] disabled:opacity-50`}>
        {pending ? "Saving…" : party ? "Save changes" : `Add ${word}`}
      </button>
    </form>
  );
}

export function SendToLabForm({ action, labs, today }: { action: FormAction; labs: { id: string; name: string }[]; today: string }) {
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  return (
    <form action={(fd) => run(fd)} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`${id}-lab`}>
            Lab <span aria-hidden="true">*</span>
          </label>
          <select id={`${id}-lab`} name="labId" className={FIELD} required defaultValue="">
            <option value="" disabled>
              Choose a lab
            </option>
            {labs.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor={`${id}-sent`}>
            Date sent <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-sent`} name="sentAt" type="date" className={FIELD} required defaultValue={today} max={today} />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-expected`}>
            Expected back (optional)
          </label>
          <input id={`${id}-expected`} name="expectedReturnAt" type="date" className={FIELD} min={today} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`${id}-note`}>
            Note (optional)
          </label>
          <input id={`${id}-note`} name="note" className={FIELD} maxLength={300} placeholder="e.g. full report with origin" />
        </div>
      </div>
      <Feedback error={error} done={done} />
      <button type="submit" disabled={pending} className="btn-primary min-h-[44px] w-full disabled:opacity-50 sm:w-auto">
        {pending ? "Sending…" : "Send to lab"}
      </button>
      <p className="text-xs text-stone-500">The stone can&apos;t be sold while it is at the lab.</p>
    </form>
  );
}

export function ReceiveFromLabForm({ action, today, sentDay, canEnterFee }: { action: FormAction; today: string; sentDay: string; canEnterFee: boolean }) {
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  return (
    <form action={(fd) => run(fd)} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${id}-date`}>
            Date back <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-date`} name="returnedAt" type="date" className={FIELD} required defaultValue={today} min={sentDay} max={today} />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-cert`}>
            Certificate number (optional)
          </label>
          <input id={`${id}-cert`} name="certificateNumber" className={FIELD} maxLength={80} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        </div>
        {canEnterFee && (
          <div>
            <label className="label" htmlFor={`${id}-fee`}>
              Lab&apos;s fee (optional)
            </label>
            <input id={`${id}-fee`} name="fee" type="number" inputMode="decimal" step="0.01" min="0" className={FIELD} aria-describedby={`${id}-fee-help`} />
            <p id={`${id}-fee-help`} className="mt-1 text-xs text-stone-500">
              Kept for reference only — not added to the stone&apos;s cost.
            </p>
          </div>
        )}
        <div className={canEnterFee ? "" : "sm:col-span-2"}>
          <label className="label" htmlFor={`${id}-note`}>
            Note (optional)
          </label>
          <input id={`${id}-note`} name="note" className={FIELD} maxLength={300} placeholder="e.g. unheated, Ceylon origin" />
        </div>
      </div>
      <Feedback error={error} done={done} />
      <button type="submit" disabled={pending} className="btn-primary min-h-[44px] w-full disabled:opacity-50 sm:w-auto">
        {pending ? "Saving…" : "Back from lab — return to stock"}
      </button>
    </form>
  );
}

/** Back from a connected lab: its certificate arrives by itself, so only the day (and a note) is asked. */
export function ReceiveFromConnectedLabForm({ action, today, warning }: { action: FormAction; today: string; warning: string | null }) {
  const id = useId();
  const { pending, error, done, run } = useCustodyAction(action);
  return (
    <form action={(fd) => run(fd)} className="space-y-3">
      <p className="text-sm text-stone-600">Press this once the stone is in your hands. It goes back into stock and can be sold again.</p>
      {warning && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{warning}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${id}-back`}>
            Date back <span aria-hidden="true">*</span>
          </label>
          <input id={`${id}-back`} name="returnedAt" type="date" className={FIELD} required defaultValue={today} max={today} />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-note`}>
            Note (optional)
          </label>
          <input id={`${id}-note`} name="note" className={FIELD} maxLength={500} />
        </div>
      </div>
      <button type="submit" className="btn-primary min-h-[44px]" disabled={pending}>
        {pending ? "Saving…" : "Stone is back"}
      </button>
      <Feedback error={error} done={done} />
    </form>
  );
}
