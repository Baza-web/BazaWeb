"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { checkCodeWord, encodePriceCode, priceCodeKey, PRICE_CODE_LENGTH } from "@/lib/priceCode";
import { Feedback, FIELD, useCustodyAction, type CustodyActionResult, type FormAction } from "./CustodyForms";

/** The letter that stands for each digit, in the order 1,2,…,9,0. */
export function PriceCodeKey({ word }: { word: string }) {
  const key = priceCodeKey(word);
  if (key.length === 0) return null;
  return (
    <dl className="grid grid-cols-5 gap-2 sm:grid-cols-10" aria-label="Which letter stands for which digit">
      {key.map((k) => (
        <div key={k.digit} className="rounded-lg border border-stone-200 bg-white px-1 py-2 text-center">
          <dt className="text-xs text-stone-500">{k.digit}</dt>
          <dd className="font-mono text-lg font-semibold text-ink-900">{k.letter}</dd>
        </div>
      ))}
    </dl>
  );
}

const EXAMPLE_AMOUNT = 250000;

/** Set, change or remove the business's price code word (Owner/Admin). */
export function PriceCodeForm({
  action,
  removeAction,
  currentWord,
  exampleLabel,
}: {
  action: FormAction;
  removeAction: () => Promise<CustodyActionResult>;
  currentWord: string | null;
  /** The example amount as money text, formatted on the server (e.g. "LKR 250,000.00"). */
  exampleLabel: string;
}) {
  const id = useId();
  const router = useRouter();
  const { pending, error, done, run } = useCustodyAction(action);
  const [word, setWord] = useState("");
  const [touched, setTouched] = useState(false);
  const [removing, startRemove] = useTransition();
  const [removeError, setRemoveError] = useState<string | null>(null);
  const check = checkCodeWord(word);
  const showProblem = touched && word.trim() !== "" && !check.ok;

  function submit(formData: FormData) {
    setTouched(true);
    if (!check.ok) return;
    if (
      currentWord &&
      check.word !== currentWord &&
      !window.confirm("Change the code word?\n\nEvery coded cost will be written with the new word from now on. Tags and packets already marked with the old word will no longer match.")
    ) {
      return;
    }
    run(formData, () => {
      setWord("");
      setTouched(false);
    });
  }

  function remove() {
    if (!window.confirm("Remove the price code?\n\nThe coded cost will stop showing on every item until a new word is set.")) return;
    setRemoveError(null);
    startRemove(async () => {
      try {
        const result = await removeAction();
        if ("error" in result) setRemoveError(result.error);
        else router.refresh();
      } catch {
        setRemoveError("Couldn't reach the server — check your connection and try again. Nothing was changed.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <form action={submit} className="space-y-3" noValidate>
        <div>
          <label className="label" htmlFor={`${id}-word`}>
            {currentWord ? "New code word" : "Code word"} <span aria-hidden="true">*</span>
          </label>
          <input
            id={`${id}-word`}
            name="word"
            type="text"
            className={`${FIELD} font-mono uppercase tracking-widest`}
            value={word}
            onChange={(e) => setWord(e.target.value)}
            onBlur={() => setTouched(true)}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={30}
            required
            aria-invalid={showProblem}
            aria-describedby={`${id}-help ${id}-state`}
          />
          <p id={`${id}-help`} className="mt-1 text-xs text-stone-500">
            Exactly {PRICE_CODE_LENGTH} letters, each used only once. One word or two short words both work — spaces are ignored.
          </p>
          <div id={`${id}-state`} aria-live="polite" className="mt-2">
            {showProblem && !check.ok && (
              <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
                <WarningCircle size={16} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{check.error}</span>
              </p>
            )}
            {check.ok && (
              <div className="space-y-2">
                <p className="flex items-start gap-1.5 text-sm text-emerald-800">
                  <CheckCircle size={16} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>
                    This word works. A cost of {exampleLabel} would be written as{" "}
                    <span className="font-mono font-semibold">{encodePriceCode(EXAMPLE_AMOUNT, check.word)}</span>.
                  </span>
                </p>
                <PriceCodeKey word={check.word} />
              </div>
            )}
          </div>
        </div>
        <Feedback error={error} done={done} />
        <button type="submit" className="btn-primary min-h-[44px] w-full sm:w-auto" disabled={pending || removing}>
          {pending ? "Saving…" : currentWord ? "Change code word" : "Save code word"}
        </button>
      </form>

      {currentWord && (
        <div className="border-t border-stone-200 pt-4">
          <p className="text-sm text-stone-600">Stop using a price code altogether:</p>
          {removeError && (
            <p role="alert" className="mt-2 flex items-start gap-1.5 text-sm text-red-700">
              <WarningCircle size={16} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{removeError}</span>
            </p>
          )}
          <button type="button" className="btn-danger mt-2 min-h-[44px] w-full sm:w-auto" onClick={remove} disabled={pending || removing}>
            {removing ? "Removing…" : "Remove price code"}
          </button>
        </div>
      )}
    </div>
  );
}
