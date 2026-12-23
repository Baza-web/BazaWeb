"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowsClockwise, CheckCircle, CircleNotch, WarningCircle } from "@/components/icons";
import { refreshAllGrlCertification } from "@/app/(app)/certification/actions";

/** "Refresh all" on the Certification page — re-checks every linked certificate and open request with the lab, now. */
export function RefreshAllButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  function handleClick() {
    setResult(null);
    startTransition(async () => {
      try {
        const outcome = await refreshAllGrlCertification();
        setResult({ ok: outcome.ok, text: outcome.ok ? outcome.message : outcome.error });
        router.refresh();
      } catch {
        setResult({ ok: false, text: "Something went wrong — try again in a moment." });
      }
    });
  }

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <button type="button" className="btn-secondary min-h-[44px] print:hidden" onClick={handleClick} disabled={pending}>
        {pending ? (
          <CircleNotch size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <ArrowsClockwise size={16} aria-hidden="true" />
        )}
        {pending ? "Checking with the lab…" : "Refresh all"}
      </button>
      {result && (
        <p
          role={result.ok ? "status" : "alert"}
          className={`flex max-w-sm items-start gap-1.5 text-xs ${result.ok ? "text-green-800" : "text-red-700"}`}
        >
          {result.ok ? (
            <CheckCircle size={14} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
          ) : (
            <WarningCircle size={14} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
          )}
          {result.text}
        </p>
      )}
    </div>
  );
}
