"use client";

import { useState, useTransition } from "react";
import { orderStones } from "@/app/(app)/listing-help/actions";
import { EXTRA_STONES } from "@/lib/listingHelpRules";
import { useHelp } from "./HelpContext";

/** Shown when no stone is left. It may stand inside another form, so its button never sends that one. */
export function OrderStones() {
  const help = useHelp();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (!help || help.open) return null;
  return (
    <div className="space-y-3 rounded-lg bg-brand-50 p-4 text-sm text-stone-700">
      <p>
        <strong className="font-semibold text-ink-900">The listing helper</strong> puts a clean background behind your photos and writes the name, the text and the posts. {EXTRA_STONES.stones} stones cost {EXTRA_STONES.price}, and stay until you use them.
      </p>
      {help.order === "asked" ? (
        <p role="status" className="font-medium text-ink-900">
          You ordered {EXTRA_STONES.stones} stones. We write to you about how to pay, and add them when the money has arrived.
        </p>
      ) : help.order === "can" ? (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await orderStones().catch(() => ({ error: "That didn't go through. Check your connection and try again." }));
              if (result.error) setError(result.error);
              else help.update({ order: "asked" });
            })
          }
          className="btn-secondary min-h-[44px]"
        >
          {pending ? "Sending…" : `Order ${EXTRA_STONES.stones} stones for ${EXTRA_STONES.price}`}
        </button>
      ) : (
        <p>The owner can order them once the shop is approved.</p>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
