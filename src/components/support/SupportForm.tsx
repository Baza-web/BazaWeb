"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";

/** A form that keeps what was typed when something is wrong, and says what. */
export function SupportForm({
  action,
  children,
  submit,
  pending: waiting,
  done,
  secondary = false,
}: {
  action: (data: FormData) => Promise<{ error?: string } | void>;
  children: ReactNode;
  submit: string;
  pending: string;
  /** Said after it worked, when the page itself doesn't change. */
  done?: string;
  secondary?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [worked, setWorked] = useState(false);
  const [pending, start] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError(null);
    setWorked(false);
    start(async () => {
      try {
        const result = await action(data);
        if (result?.error) return setError(result.error);
        if (done) setWorked(true);
        else form.reset();
      } catch (err) {
        // A move to another page travels as an error; let it through.
        if (err && typeof err === "object" && "digest" in err && String(err.digest).startsWith("NEXT_REDIRECT")) throw err;
        setError("That didn't go through. Check your connection and try again; what you wrote is still here.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {children}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={`${secondary ? "btn-secondary" : "btn-primary"} min-h-[44px] disabled:cursor-wait`}>
          {pending ? waiting : submit}
        </button>
        <span role="status" className="text-sm text-green-700">
          {worked ? done : ""}
        </span>
      </div>
    </form>
  );
}
