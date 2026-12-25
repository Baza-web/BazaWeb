"use client";

import { createContext, useContext, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";

export type FieldFormResult = { error: string; field?: string } | void;

const Problem = createContext<{ error: string; field?: string } | null>(null);

/** Under a box: what is wrong with it. Give the box `aria-describedby={`${name}-problem`}`. */
export function FieldError({ name, className = "mt-1 text-sm font-medium text-red-700" }: { name: string; className?: string }) {
  const problem = useContext(Problem);
  return (
    <p id={`${name}-problem`} className={problem?.field === name ? className : "hidden"}>
      {problem?.field === name ? problem.error : ""}
    </p>
  );
}

/**
 * A form that keeps what was typed when something is wrong, says it next to
 * the box it is about, and takes the person there.
 */
export function FieldForm({
  action,
  children,
  submit,
  pending: waiting,
  className,
  buttonClassName,
  errorClassName = "bg-red-50 px-3 py-2 text-sm text-red-700",
}: {
  action: (data: FormData) => Promise<FieldFormResult>;
  children: ReactNode;
  submit: string;
  pending: string;
  className?: string;
  buttonClassName: string;
  errorClassName?: string;
}) {
  const [problem, setProblem] = useState<{ error: string; field?: string } | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!problem?.field) return;
    const found = ref.current?.elements.namedItem(problem.field);
    const box = found instanceof RadioNodeList ? found[0] : found;
    if (!(box instanceof HTMLElement)) return;
    box.setAttribute("aria-invalid", "true");
    if (box.offsetParent) box.focus();
    document.getElementById(`${problem.field}-problem`)?.scrollIntoView({ block: "center" });
    return () => box.removeAttribute("aria-invalid");
  }, [problem]);

  /** Once the box is changed, what was said about it is out of date. A photo field's button has no name of its own. */
  function onChange(event: FormEvent<HTMLFormElement>) {
    const box = event.target as HTMLInputElement;
    if (problem?.field && (box.name === problem.field || (box.type === "file" && problem.field === "photos"))) setProblem(null);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setProblem(null);
    start(async () => {
      try {
        setProblem((await action(data)) ?? null);
      } catch (err) {
        // A move to another page travels as an error; let it through.
        if (err && typeof err === "object" && "digest" in err && String(err.digest).startsWith("NEXT_REDIRECT")) throw err;
        setProblem({ error: "That didn't go through. Check your connection and try again; what you wrote is still here." });
      }
    });
  }

  return (
    <form ref={ref} onSubmit={onSubmit} onChange={onChange} className={className}>
      <Problem.Provider value={problem}>{children}</Problem.Provider>
      <div className="space-y-3">
        {problem && (
          <p role="alert" className={errorClassName}>
            {problem.error}
          </p>
        )}
        <button type="submit" disabled={pending} className={`${buttonClassName} disabled:cursor-wait disabled:opacity-60`}>
          {pending ? waiting : submit}
        </button>
      </div>
    </form>
  );
}
