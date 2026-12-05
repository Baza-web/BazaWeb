"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createShift } from "@/app/(app)/roster/actions";

export function RosterShiftForm({
  staffOptions,
  fixedStaff,
}: {
  staffOptions?: { id: string; name: string }[];
  /** When set, this form rosters only this one staff member (e.g. embedded on their own HR profile) — the picker is replaced with a locked, hidden field instead of a dropdown. */
  fixedStaff?: { id: string; name: string };
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const result = await createShift(formData);
      if (result.error) {
        setError(result.error);
        return;
      }
      formRef.current?.reset();
      router.refresh();
    });
  }

  return (
    <form ref={formRef} action={handleSubmit} className="space-y-4">
      {fixedStaff ? (
        <input type="hidden" name="staffId" value={fixedStaff.id} />
      ) : (
        <div>
          <label className="label">Staff member</label>
          <select className="input" name="staffId" required defaultValue="">
            <option value="" disabled>
              Choose who&apos;s working
            </option>
            {(staffOptions ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label className="label">Date</label>
        <input className="input" name="date" type="date" required />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label">Start time</label>
          <input className="input" name="startTime" type="time" required defaultValue="09:00" />
        </div>
        <div>
          <label className="label">End time</label>
          <input className="input" name="endTime" type="time" required defaultValue="17:00" />
        </div>
      </div>
      <div>
        <label className="label">Note (optional)</label>
        <input className="input" name="note" type="text" placeholder="e.g. Covering the front counter" />
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={pending} className="btn-primary disabled:opacity-50">
        {pending ? "Assigning…" : "Assign shift"}
      </button>
    </form>
  );
}
