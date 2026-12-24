"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** A form's button that says it is working and can't be pressed twice. */
export function SubmitButton({ children, pending: waiting, className }: { children: ReactNode; pending: string; className: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={`${className} disabled:cursor-wait disabled:opacity-60`} disabled={pending} aria-live="polite">
      {pending ? waiting : children}
    </button>
  );
}
