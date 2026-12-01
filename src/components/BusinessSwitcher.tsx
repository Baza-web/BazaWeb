"use client";

import { useState, useTransition } from "react";
import { switchBusiness } from "@/app/(app)/actions";
import { Storefront, CaretDown } from "./icons";

type LinkedAccountSummary = { staffId: string; businessId: string; businessName: string };

export function BusinessSwitcher({
  accounts,
  currentBusinessId,
}: {
  accounts: LinkedAccountSummary[];
  currentBusinessId: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  if (accounts.length < 2) return null;

  const current = accounts.find((a) => a.businessId === currentBusinessId);

  function handlePick(staffId: string) {
    setOpen(false);
    startTransition(async () => {
      await switchBusiness(staffId);
    });
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={pending}
        className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-2 text-sm text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-50"
        title="Switch business"
      >
        <Storefront size={17} aria-hidden="true" />
        <span className="hidden max-w-[10rem] truncate sm:inline">{current?.businessName ?? "Switch business"}</span>
        <CaretDown size={14} aria-hidden="true" />
      </button>

      {open && (
        <>
          <button
            aria-label="Dismiss business switcher"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-30 cursor-default"
          />
          <div className="absolute right-0 top-full z-40 mt-1 w-56 rounded-lg border border-stone-200 bg-white py-1 shadow-lg">
            {accounts.map((a) => (
              <button
                key={a.staffId}
                type="button"
                onClick={() => handlePick(a.staffId)}
                disabled={a.businessId === currentBusinessId}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors ${
                  a.businessId === currentBusinessId
                    ? "bg-brand-50 font-medium text-brand-700"
                    : "cursor-pointer text-stone-700 hover:bg-stone-50"
                }`}
              >
                {a.businessName}
                {a.businessId === currentBusinessId && <span className="text-xs text-brand-600">Current</span>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
