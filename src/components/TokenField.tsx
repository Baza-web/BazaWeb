"use client";

import { useId, useState } from "react";
import { Eye, EyeSlash } from "./icons";

/** A password-type input with a show/hide toggle — for pasting an access token without it being visible by default. */
export function TokenField({ name, required }: { name: string; required?: boolean }) {
  const [visible, setVisible] = useState(false);
  const id = useId();

  return (
    <div className="relative">
      <input
        id={id}
        className="input pr-10"
        name={name}
        type={visible ? "text" : "password"}
        autoComplete="off"
        required={required}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide token" : "Show token"}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:text-ink-700"
      >
        {visible ? <EyeSlash size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}
