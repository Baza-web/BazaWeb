"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { bringNecklaces, loadNecklaces, saveNecklaces } from "@/app/(app)/name-necklaces/actions";
import { NECKLACE_MM } from "@/lib/nameNecklace";
import { mergeEdits, withEdits, type NecklaceEdit, type NecklaceEdits, type NecklaceLists } from "@/lib/necklaceSheet";

const LOOK_AGAIN_MS = 15_000;

/**
 * The shop's shared list on this screen. Changes made here show at once and
 * are saved behind; what colleagues change comes in every few seconds.
 */
export function useNecklaceList(initial: NecklaceLists, businessId: string, onBrought: (names: number, stillHere: number) => void) {
  const [lists, setLists] = useState(initial);
  const [state, setState] = useState<"saved" | "saving" | "failed">("saved");
  const unsaved = useRef<NecklaceEdits>({});
  /** Half-typed widths: shown, but not sent until the person leaves the field. */
  const typing = useRef<NecklaceEdits>({});
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  /** One request at a time, so each answer is newer than the one before it. */
  const ask = useCallback(<T extends { lists: NecklaceLists }>(job: () => Promise<T | null>): Promise<T> => {
    waiting.current++;
    const turn = queue.current.then(async () => {
      try {
        const answer = await job();
        if (!answer) throw new Error("Refused.");
        const here = new Set(answer.lists.rows.map((r) => r.id));
        // Nothing left to save on one a colleague printed or removed.
        for (const edits of [unsaved.current, typing.current]) for (const id of Object.keys(edits)) if (!here.has(id)) delete edits[id];
        setLists(withEdits(answer.lists, mergeEdits(unsaved.current, typing.current)));
        setState(Object.keys(unsaved.current).length > 0 ? "saving" : "saved");
        return answer;
      } catch (e) {
        setState("failed");
        throw e;
      } finally {
        waiting.current--;
      }
    });
    queue.current = turn.catch(() => {});
    return turn;
  }, []);

  const save = useCallback(() => {
    clearTimeout(timer.current);
    if (Object.keys(unsaved.current).length === 0) return;
    setState("saving");
    ask(async () => {
      const sent = unsaved.current;
      unsaved.current = {};
      try {
        const answer = await saveNecklaces(Object.entries(sent).map(([id, edit]) => ({ id, edit })));
        if (!answer) throw new Error("Refused.");
        return answer;
      } catch (e) {
        unsaved.current = mergeEdits(sent, unsaved.current); // tried again at the next look
        throw e;
      }
    }).catch(() => {});
  }, [ask]);

  const change = useCallback(
    (edits: NecklaceEdits, wait = 0) => {
      for (const id of Object.keys(edits)) delete typing.current[id];
      unsaved.current = mergeEdits(unsaved.current, edits);
      setLists((l) => withEdits(l, edits));
      setState("saving");
      clearTimeout(timer.current);
      timer.current = setTimeout(save, wait);
    },
    [save],
  );
  const type = useCallback((id: string, edit: NecklaceEdit) => {
    typing.current = mergeEdits(typing.current, { [id]: edit });
    setLists((l) => withEdits(l, { [id]: edit }));
  }, []);

  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== "visible" || waiting.current > 0) return;
      if (Object.keys(unsaved.current).length > 0) save();
      else ask(loadNecklaces).catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") return look();
      // Off to WhatsApp in the middle of typing: keep what can be kept.
      for (const [id, edit] of Object.entries(typing.current)) {
        const width = Number(edit.widthMm);
        if (width >= NECKLACE_MM.min && width <= NECKLACE_MM.max) unsaved.current = mergeEdits(unsaved.current, { [id]: edit });
      }
      save();
    };
    const every = setInterval(look, LOOK_AGAIN_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(every);
      document.removeEventListener("visibilitychange", onVisibility);
      save(); // leaving the page inside the app
    };
  }, [ask, save]);

  useEffect(() => {
    if (state !== "failed") return;
    const warn = (e: BeforeUnloadEvent) => Object.keys(unsaved.current).length > 0 && e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state]);

  // Until 25 December 2026 the list was kept in each browser. What this one still has joins the shared list, once.
  const tell = useRef(onBrought);
  tell.current = onBrought;
  useEffect(() => {
    const key = `necklace-list:${businessId}`;
    let kept: { rows?: { id: string }[]; printed?: { id: string }[] } | null = null;
    try {
      kept = JSON.parse(window.localStorage.getItem(key) ?? "null");
    } catch {
      return;
    }
    const rows = Array.isArray(kept?.rows) ? kept.rows : [];
    const printed = Array.isArray(kept?.printed) ? kept.printed : [];
    if (rows.length + printed.length === 0) return;
    ask(() => bringNecklaces({ rows, printed }))
      .then(({ taken }) => {
        const stay = rows.filter((r) => !taken.includes(r?.id));
        if (stay.length > 0) window.localStorage.setItem(key, JSON.stringify({ rows: stay, printed: [] }));
        else window.localStorage.removeItem(key);
        if (rows.length > 0) tell.current(rows.length - stay.length, stay.length);
      })
      .catch(() => {}); // still in this browser, tried again the next time the page opens
  }, [ask, businessId]);

  return { lists, state, ask, change, type, isTyping: (id: string) => id in typing.current };
}
