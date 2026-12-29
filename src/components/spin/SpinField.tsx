"use client";

import { useEffect, useRef, useState } from "react";
import { spinName } from "@/lib/spin";
import { SpinView } from "./SpinView";
import type { Made } from "./make";

export type Spin = { files: string[]; full: boolean };
type State = { at: "none" } | { at: "had"; spin: Spin } | { at: "chosen"; video: string } | { at: "making"; video: string; part: number } | { at: "made"; video: string; made: Made; shown: string[]; round: boolean | null };

/**
 * A view of the piece that buyers can turn, from a video the seller chooses.
 * The video stays on the device. Sends `spin` (keep, none or new), `spinFull`
 * and `spinFiles`, read by spinFrom (src/lib/pieceSpin.ts).
 */
export function SpinField({ had, fromShop, onBusy }: { had: Spin | null; /** Where the piece's own video in the Shopify shop can be fetched. */ fromShop?: string; onBusy?: (busy: boolean) => void }) {
  const [state, setState] = useState<State>(had ? { at: "had", spin: had } : { at: "none" });
  const [closer, setCloser] = useState(1);
  const [problem, setProblem] = useState("");
  const sent = useRef<HTMLInputElement>(null);
  const run = useRef(0);
  const addresses = useRef<string[]>([]);
  useEffect(() => () => ((run.current = -1), addresses.current.forEach((a) => URL.revokeObjectURL(a))), []);
  const address = (file: Blob) => {
    const a = URL.createObjectURL(file);
    addresses.current.push(a);
    return a;
  };

  const made = state.at === "made" ? state.made : null;
  useEffect(() => {
    const files = new DataTransfer();
    made?.files.forEach((f) => files.items.add(f));
    if (sent.current) sent.current.files = files.files;
  }, [made]);
  const busy = state.at === "making";
  useEffect(() => onBusy?.(busy), [busy, onBusy]);

  async function make(video: string) {
    const mine = ++run.current;
    setProblem("");
    setState({ at: "making", video, part: 0 });
    try {
      const { makeSpin } = await import("./make");
      const result = await makeSpin(video, closer, (part) => run.current === mine && setState({ at: "making", video, part }), () => run.current !== mine);
      if (!result || run.current !== mine) return;
      setState({ at: "made", video, made: result, shown: result.files.map(address), round: null });
    } catch (err) {
      if (run.current !== mine) return;
      setState({ at: "none" });
      setProblem(err instanceof Error && err.message.endsWith(".") ? err.message : "This video can't be used. Please try another one.");
    }
  }

  const [fetching, setFetching] = useState(false);
  async function takeFromShop() {
    const mine = ++run.current;
    setProblem("");
    setFetching(true);
    try {
      const res = await fetch(fromShop!);
      if (!res.ok) throw new Error(res.status === 404 ? "none" : "failed");
      const video = address(await res.blob());
      if (run.current === mine) (setCloser(1), setState({ at: "chosen", video }));
    } catch (err) {
      if (run.current === mine) setProblem((err as Error).message === "none" ? "This piece has no video in your Shopify shop, or the shop didn't answer. You can choose one yourself." : "The video didn't come through. Try again, or choose one yourself.");
    } finally {
      setFetching(false);
    }
  }

  const choose = (words: string) => (
    <label className="btn-secondary relative min-h-[48px] w-full border-dashed text-base focus-within:ring-2 focus-within:ring-brand-500">
      {words}
      <input
        type="file"
        accept="video/*"
        aria-describedby="spin-help"
        className="absolute inset-0 cursor-pointer opacity-0"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (!file) return;
          run.current++;
          setProblem("");
          setCloser(1);
          setState({ at: "chosen", video: address(file) });
        }}
      />
    </label>
  );
  const takeOut = (
    <button type="button" onClick={() => (run.current++, setState({ at: "none" }))} className="min-h-[44px] text-sm font-medium text-red-700 underline-offset-4 hover:underline">
      Take it out
    </button>
  );

  return (
    <div className="space-y-3">
      <input type="hidden" name="spin" value={state.at === "had" ? "keep" : state.at === "made" ? "new" : "none"} />
      <input type="hidden" name="spinFull" value={state.at === "made" && state.made.turn && state.round ? "yes" : ""} />
      <input ref={sent} type="file" name="spinFiles" multiple className="hidden" tabIndex={-1} aria-hidden="true" />

      {(state.at === "none" || state.at === "chosen") && (
        <p id="spin-help" className="text-sm text-stone-600">
          Film the piece once, all the way round, about 10 seconds. Lay the phone against something so it stays still, and turn the plate or the paper. Daylight, no flash. The video stays on your phone; only small pictures from it are kept.
        </p>
      )}
      {state.at === "none" && fromShop && (
        <button type="button" disabled={fetching} onClick={() => void takeFromShop()} className="btn-primary min-h-[48px] w-full text-base disabled:cursor-wait">
          {fetching ? "Fetching it…" : "Use the video from Shopify"}
        </button>
      )}
      {state.at === "none" && choose(fromShop ? "Or choose another video" : "Choose or take a video")}

      {state.at === "chosen" && (
        <div className="space-y-3">
          <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-xl bg-stone-100">
            <video src={state.video} muted loop autoPlay playsInline aria-label="Your video" onError={() => (setState({ at: "none" }), setProblem("This video can't be opened here. Try one taken with your phone's own camera (MP4 or MOV)."))} className="h-full w-full object-cover" style={{ transform: `scale(${closer})` }} />
          </div>
          <label className="block text-sm font-medium text-ink-900">
            Closer
            <input type="range" min={1} max={3} step={0.1} value={closer} onChange={(e) => setCloser(Number(e.target.value))} className="mt-1 block h-11 w-full accent-brand-600" />
          </label>
          <button type="button" onClick={() => void make(state.video)} className="btn-secondary min-h-[48px] w-full text-base">
            Make the view
          </button>
          {choose("Another video")}
        </div>
      )}

      {state.at === "making" && (
        <div role="status" className="space-y-2">
          <p className="text-sm text-ink-900">Taking the pictures. Keep this page open.</p>
          <div className="h-2 overflow-hidden rounded-full bg-stone-200">
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.round(state.part * 100)}%` }} />
          </div>
          <button type="button" onClick={() => (run.current++, setState({ at: "chosen", video: state.video }))} className="btn-secondary min-h-[44px]">
            Stop
          </button>
        </div>
      )}

      {state.at === "made" && (
        <div className="space-y-3">
          <SpinView key={state.shown[0]} files={state.shown} full={state.made.turn && state.round === true} name="the piece" className="mx-auto max-w-sm rounded-xl" />
          {state.made.turn ? (
            <fieldset>
              <legend className="text-sm font-medium text-ink-900">Does it go all the way round, once?</legend>
              <div className="mt-2 flex gap-2">
                {([[true, "Yes"], [false, "No"]] as const).map(([round, words]) => (
                  <label key={words} className={`btn-secondary min-h-[44px] flex-1 cursor-pointer focus-within:ring-2 focus-within:ring-brand-500 ${state.round === round ? "!border-brand-600 ring-1 ring-brand-600" : ""}`}>
                    <input type="radio" name="spinRound" checked={state.round === round} onChange={() => setState({ ...state, round })} className="sr-only" />
                    {words}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-sm text-stone-600">{state.round === null ? "Buyers trust these words, so look first." : `Buyers see “${spinName(state.round)}”.`}</p>
            </fieldset>
          ) : (
            <p className="text-sm text-stone-600">This isn&apos;t one whole turn, so buyers see “{spinName(false)}”. For a 360 view, film it again all the way round, with the phone standing still.</p>
          )}
          <div className="flex flex-wrap items-center gap-x-5">
            <button type="button" onClick={() => setState({ at: "chosen", video: state.video })} className="min-h-[44px] text-sm font-medium text-brand-700 underline-offset-4 hover:underline">
              Make it again
            </button>
            {takeOut}
          </div>
        </div>
      )}

      {state.at === "had" && (
        <div className="space-y-2">
          <SpinView files={state.spin.files} full={state.spin.full} name="the piece" className="mx-auto max-w-sm rounded-xl" />
          <div className="flex flex-wrap items-center gap-x-5">{takeOut}</div>
        </div>
      )}
      <p role="status" className={problem ? "text-sm text-red-700" : "sr-only"}>
        {problem}
      </p>
    </div>
  );
}
