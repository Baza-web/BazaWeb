"use client";

import { useState } from "react";
import { askWords } from "@/app/(app)/listing-help/actions";
import type { ListingWords } from "@/lib/listingWords";
import { useHelp } from "./HelpContext";
import { smallPhoto } from "./smallPhoto";

/** The texts for Instagram and WhatsApp, to copy. Nothing is posted from here: the seller does that. */
export function SharePosts({ words, price, link, photo }: { words: ListingWords | null; price: string | null; link: string | null; photo: string | null }) {
  const help = useHelp();
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState("");

  async function write() {
    if (!help) return;
    setWriting(true);
    setError("");
    try {
      const form = new FormData();
      const small = await smallPhoto(photo);
      if (small) form.set("small", small);
      const answer = await askWords(help.on, form);
      if ("error" in answer) setError(answer.error);
      else help.update({ counted: true, open: true, left: answer.left });
    } catch {
      setError("That didn't go through. Check your connection and try again.");
    } finally {
      setWriting(false);
    }
  }

  // Price and link are put in here, never by the AI: they are always today's.
  const whatsapp = words && [words.whatsapp, price && `Price: ${price}`, link].filter(Boolean).join("\n\n");
  const instagram = words && [words.instagram, words.hashtags.map((t) => `#${t}`).join(" ")].filter(Boolean).join("\n\n");
  return (
    <div className="space-y-5">
      {instagram && <Post name="Instagram" text={instagram} />}
      {whatsapp && (
        <Post name="WhatsApp" text={whatsapp}>
          <a href={`https://wa.me/?text=${encodeURIComponent(whatsapp)}`} target="_blank" rel="noreferrer" className="btn-secondary min-h-[44px]">
            Open WhatsApp
          </a>
        </Post>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {help?.open && help.words && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={() => void write()} disabled={writing} className="btn-secondary min-h-[44px] disabled:cursor-wait">
            {writing ? "Writing…" : words ? "Write them another way" : "Write the posts for me"}
          </button>
          <p className="text-sm text-stone-600">
            {help.counted ? "This stone is counted. Trying again is free." : "Uses 1 stone."} {help.left}.
          </p>
        </div>
      )}
    </div>
  );
}

function Post({ name, text, children }: { name: string; text: string; children?: React.ReactNode }) {
  const [done, setDone] = useState("");
  return (
    <div>
      <h3 className="font-semibold text-ink-900">{name}</h3>
      <p className="mt-2 whitespace-pre-line rounded-lg bg-stone-50 p-4 text-sm leading-relaxed text-stone-700 [overflow-wrap:anywhere]">{text}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => setDone("Copied"),
              () => setDone("Your browser didn't allow it. Hold the text to copy it."),
            )
          }
          className="btn-secondary min-h-[44px]"
        >
          Copy<span className="sr-only"> the text for {name}</span>
        </button>
        {children}
        <span role="status" className="text-sm text-green-700">
          {done}
        </span>
      </div>
    </div>
  );
}
