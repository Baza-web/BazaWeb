"use client";

import { useRef, useState } from "react";
import { askWords } from "@/app/(app)/listing-help/actions";
import { FieldError } from "@/components/FieldForm";
import { useHelp } from "./HelpContext";
import { OrderStones } from "./OrderStones";
import { smallPhoto } from "./smallPhoto";

type Own = { name: string; about: string };

/** The name and the text buyers read, and the helper that writes them. Nothing is saved before the seller presses the form's own button. */
export function WordsFields({ name: hadName = "", about: hadAbout = "", example }: { name?: string; about?: string; example: string }) {
  const help = useHelp();
  const box = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(hadName);
  const [about, setAbout] = useState(hadAbout);
  const [own, setOwn] = useState<Own | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");

  async function write() {
    const form = box.current?.closest("form");
    if (!help || !form) return;
    setWriting(true);
    setError("");
    setSaid("");
    try {
      const boxes = new FormData(form);
      boxes.delete("photos"); // the large ones; the helper looks at a small one
      const photo = await smallPhoto(form.querySelector<HTMLImageElement>("[data-photo] img")?.src ?? null);
      if (photo) boxes.set("small", photo);
      const answer = await askWords(help.on, boxes);
      if ("error" in answer) return setError(answer.error);
      setOwn((was) => was ?? { name, about });
      setName(answer.words.title);
      setAbout(answer.words.description);
      setAsk(answer.ask);
      setSaid("Written. Read it, and change what you like.");
      help.update({ counted: true, open: true, left: answer.left });
    } catch {
      setError("That didn't go through. Check your connection and try again.");
    } finally {
      setWriting(false);
    }
  }

  return (
    <div ref={box} className="space-y-4">
      {help?.open && help.words && (
        <div className="space-y-2 rounded-lg bg-brand-50 p-4">
          <p className="text-sm text-stone-700">The helper writes it from the details of this piece and the first photo. It adds nothing you didn&apos;t say.</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={() => void write()} disabled={writing} className="btn-secondary min-h-[44px] disabled:cursor-wait">
              {writing ? "Writing…" : own ? "Write it another way" : "Write it for me"}
            </button>
            <p className="text-sm text-stone-600">
              {help.counted ? "This stone is counted. Trying again is free." : "Uses 1 stone."} {help.left}.
            </p>
          </div>
        </div>
      )}
      <OrderStones />
      <p role="status" className={said ? "text-sm font-medium text-green-700" : "sr-only"}>
        {said}
      </p>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <div>
        <label className="label" htmlFor="piece-name">
          Name buyers see
        </label>
        <input id="piece-name" name="name" className="input" autoComplete="off" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder={example} aria-describedby="name-problem" />
        <FieldError name="name" />
      </div>
      <div>
        <label className="label" htmlFor="piece-about">
          More about it (optional)
        </label>
        <textarea id="piece-about" name="onlineDescription" className="input" rows={5} maxLength={3000} value={about} onChange={(e) => setAbout(e.target.value)} />
      </div>
      {own && (own.name || own.about) && (
        <button
          type="button"
          onClick={() => {
            setName(own.name);
            setAbout(own.about);
            setOwn(null);
            setSaid("");
          }}
          className="btn-secondary min-h-[44px]"
        >
          Put my own words back
        </button>
      )}
      {ask && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <strong className="block font-semibold">Buyers will ask</strong>
          {ask}
        </p>
      )}
    </div>
  );
}
