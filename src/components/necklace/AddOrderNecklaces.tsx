"use client";

import { useId, useState, useTransition } from "react";
import { Plus } from "@phosphor-icons/react";
import { addNecklaces } from "@/app/(app)/name-necklaces/actions";
import { MAX_NECKLACE_NAME } from "@/lib/nameNecklace";
import { MAX_NECKLACE_LIST, namesFromText } from "@/lib/necklaceSheet";

/** Puts names on the shop's necklace list, already tied to this order. */
export function AddOrderNecklaces({ orderId }: { orderId: string }) {
  const [names, setNames] = useState("");
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const id = useId();

  const add = () =>
    start(async () => {
      setMessage(null);
      const wanted = namesFromText(names);
      if (wanted.length === 0) return setMessage({ bad: true, text: "Type the name first." });
      try {
        const answer = await addNecklaces(wanted, orderId);
        if (!answer) throw new Error("Refused.");
        if (answer.full) return setMessage({ bad: true, text: `The necklace list holds ${MAX_NECKLACE_LIST} names. Print or remove some there first.` });
        setNames(answer.left.join("\n"));
        setMessage(
          answer.left.length > 0
            ? { bad: true, text: `Not added: ${answer.left.join(", ")}. Use English letters without symbols, ${MAX_NECKLACE_NAME} letters at most.` }
            : { bad: false, text: "Added. Send the 12 designs from the necklace list." },
        );
      } catch {
        setMessage({ bad: true, text: "That did not work. Check the connection and try again." });
      }
    });

  return (
    <div className="max-w-md space-y-3">
      <div>
        <label htmlFor={id} className="label">Name on the necklace</label>
        <textarea id={id} className="input" rows={2} value={names} onChange={(e) => setNames(e.target.value)} autoCapitalize="words" autoComplete="off" spellCheck={false} aria-describedby={`${id}-help`} />
        <p id={`${id}-help`} className="mt-1.5 text-sm text-stone-600">Exactly as it should be made. More than one necklace: one name on each line.</p>
      </div>
      <button type="button" className="btn-secondary min-h-[44px]" onClick={add} disabled={busy}>
        <Plus size={18} aria-hidden="true" />
        {busy ? "Adding…" : "Add to this order"}
      </button>
      <p aria-live="polite" className={`text-sm font-medium ${message?.bad ? "text-red-700" : "text-stone-800"}`}>{message?.text}</p>
    </div>
  );
}
