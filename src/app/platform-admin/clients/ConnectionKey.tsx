"use client";

import { useState, useTransition } from "react";
import { makeConnectionKey } from "./actions";

/** Makes a system's connection key and shows it this one time. */
export function ConnectionKey({ system, label, exists }: { system: string; label: string; exists: boolean }) {
  const [key, setKey] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  const make = () =>
    start(async () => {
      setError(null);
      try {
        const result = await makeConnectionKey(system);
        if (result.key) setKey(result.key);
        else setError(result.error ?? "That didn't go through. Try again.");
      } catch {
        setError("That didn't go through. Check your connection and try again.");
      }
      setAsking(false);
    });

  if (key) {
    return (
      <div role="status" className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        <p>
          This key is shown only now. Put it in {label}&apos;s own settings on its server, and nowhere else. Don&apos;t send it in a chat.
        </p>
        <code className="block rounded bg-white p-2 text-xs [overflow-wrap:anywhere]" data-testid={`key-${system}`}>
          {key}
        </code>
        <button
          type="button"
          className="btn-secondary min-h-[44px]"
          onClick={() => navigator.clipboard.writeText(key).then(() => setCopied(true), () => setError("Copying didn't work. Press and hold the key to copy it."))}
        >
          {copied ? "Copied" : "Copy the key"}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {asking ? (
        <>
          <p className="text-sm text-stone-700">The key {label} uses now stops working at once. Until the new one is in its settings, it goes on with the last answers it had.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-danger min-h-[44px]" disabled={pending} onClick={make}>
              {pending ? "Making…" : "Yes, replace the key"}
            </button>
            <button type="button" className="btn-secondary min-h-[44px]" disabled={pending} onClick={() => setAsking(false)}>
              Keep it
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="btn-secondary min-h-[44px]" disabled={pending} onClick={exists ? () => setAsking(true) : make}>
          {pending ? "Making…" : exists ? "Replace the key" : "Make a connection key"}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
