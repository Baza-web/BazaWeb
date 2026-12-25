"use client";

import { useState } from "react";

/** A box for a new password that can show what was typed. */
export function PasswordBox({ id, name, className, describedBy }: { id: string; name: string; className: string; describedBy?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input id={id} name={name} type={shown ? "text" : "password"} required minLength={10} maxLength={200} autoComplete="new-password" aria-describedby={describedBy} className={`${className} pr-20`} />
      <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown} aria-label="Show the password" className="absolute inset-y-0 right-0 px-4 text-sm font-semibold underline underline-offset-4 hover:no-underline">
        {shown ? "Hide" : "Show"}
      </button>
    </div>
  );
}
