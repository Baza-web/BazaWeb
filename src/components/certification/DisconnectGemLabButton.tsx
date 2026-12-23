"use client";

import { useTransition } from "react";

/** Disconnect asks first — it stops this lab's certificates being refreshed for the whole business. */
export function DisconnectGemLabButton({ laboratoryName, action }: { laboratoryName: string; action: () => Promise<void> }) {
  const [pending, startTransition] = useTransition();
  function handleClick() {
    if (
      !confirm(
        `Disconnect ${laboratoryName}?\n\nIts certificates stay on your items, but they can no longer be refreshed — and after a week without a refresh they stop showing on your public pages. You can reconnect with a key at any time.`,
      )
    ) {
      return;
    }
    startTransition(() => action());
  }
  return (
    <button type="button" className="btn-danger min-h-[44px] text-sm" onClick={handleClick} disabled={pending}>
      {pending ? "Disconnecting…" : "Disconnect"}
    </button>
  );
}
