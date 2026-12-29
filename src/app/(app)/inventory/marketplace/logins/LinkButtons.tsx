"use client";

import { useState } from "react";

/** Copy the link, or open WhatsApp with it: nothing is sent until the person presses send there. */
export function LinkButtons({ link, shop, message }: { link: string; shop: string; message: string }) {
  const [said, setSaid] = useState("");
  return (
    <>
      <button
        type="button"
        className="btn-secondary min-h-[44px]"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setSaid("Copied");
          } catch {
            setSaid("Your browser didn't allow copying. Press and hold the link instead.");
          }
        }}
      >
        Copy the link<span className="sr-only"> for {shop}</span>
      </button>
      <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className="btn-secondary min-h-[44px]">
        Send by WhatsApp<span className="sr-only"> for {shop}</span>
      </a>
      <span role="status" className="text-sm text-stone-600">{said}</span>
    </>
  );
}
