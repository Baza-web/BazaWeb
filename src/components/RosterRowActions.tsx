"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateShift, deleteShift } from "@/app/(app)/roster/actions";

function toDateInputValue(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function RosterRowActions({
  shiftId,
  date,
  startTime,
  endTime,
  note,
}: {
  shiftId: string;
  date: Date;
  startTime: string;
  endTime: string;
  note: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleSave(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const result = await updateShift(shiftId, formData);
      if (result.error) {
        setError(result.error);
        return;
      }
      setEditing(false);
      router.refresh();
    });
  }

  function handleDelete() {
    if (!confirm("Remove this shift? The staff member will be notified.")) return;
    startTransition(async () => {
      await deleteShift(shiftId);
      router.refresh();
    });
  }

  if (!editing) {
    return (
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setEditing(true)} className="text-xs text-brand-700 hover:underline">
          Edit
        </button>
        <button type="button" onClick={handleDelete} disabled={pending} className="text-xs text-red-600 hover:underline disabled:opacity-50">
          Delete
        </button>
      </div>
    );
  }

  return (
    <form action={handleSave} className="space-y-2 rounded-lg border border-stone-200 bg-stone-50 p-2">
      <div>
        <label className="label">Date</label>
        <input type="date" name="date" required defaultValue={toDateInputValue(date)} className="input text-xs" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Start</label>
          <input type="time" name="startTime" required defaultValue={startTime} className="input text-xs" />
        </div>
        <div>
          <label className="label">End</label>
          <input type="time" name="endTime" required defaultValue={endTime} className="input text-xs" />
        </div>
      </div>
      <div>
        <label className="label">Note</label>
        <input type="text" name="note" defaultValue={note ?? ""} className="input text-xs" />
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="btn-primary px-2 py-1 text-xs disabled:opacity-50">
          Save
        </button>
        <button type="button" onClick={() => setEditing(false)} className="btn-secondary px-2 py-1 text-xs">
          Cancel
        </button>
      </div>
    </form>
  );
}
