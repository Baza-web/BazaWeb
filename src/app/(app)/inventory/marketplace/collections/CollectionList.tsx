"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MAIN_SHOP, OWN_SHOP, brandOrder, openingOrder } from "@/lib/collectionShops";
import type { Opened } from "@/lib/shopifyConnect";
import { allOpened, openOne } from "./actions";

export type Row = {
  handle: string;
  title: string;
  count: number | null;
  tick: boolean;
  never: boolean;
  why: string | null;
  /** Which shop it goes into when the shops are the brands, and when each collection gets its own (src/lib/collectionShops.ts). */
  byBrand: string;
  byCollection: string;
  /** Connected before: the shop it is in. */
  shop: string | null;
};

/** Shopify asks for a minute. A little more, and a few times before we give up. */
const BUSY_WAIT = 65;
const BUSY_TRIES = 5;
const isBusy = (said: Opened) => said.state === "problem" && /busy|could not be reached/.test(said.text);

/** Tick, choose the shops, press once, and watch them come in one after the other. What is done stays done if the page is closed. */
export function CollectionList({ store, rows, brands, mainShop, branches, branchId }: { store: string; rows: Row[]; brands: { id: string; name: string }[]; mainShop: string; branches: { id: string; name: string }[]; branchId: string }) {
  const free = rows.filter((r) => !r.shop && !r.never);
  const [ticked, setTicked] = useState(() => new Set(free.filter((r) => r.tick).map((r) => r.handle)));
  const [branch, setBranch] = useState(branchId);
  const [way, setWay] = useState<"brand" | "collection">(brands.length > 0 ? "brand" : "collection");
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const goes = (r: Row) => chosen[r.handle] ?? (way === "brand" ? r.byBrand : r.byCollection);
  const [done, setDone] = useState<Record<string, Opened>>({});
  const [now, setNow] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const stop = useRef(false);

  useEffect(() => {
    if (!now) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [now]);

  const isOpen = (r: Row) => Boolean(r.shop) || (done[r.handle] !== undefined && done[r.handle].state !== "problem");
  const todo = free.filter((r) => ticked.has(r.handle) && !isOpen(r));
  const opened = Object.values(done).filter((d) => d.state === "open").length;
  const wrong = Object.values(done).filter((d) => d.state === "problem").length;

  const ask = async (r: Row): Promise<Opened> => {
    try {
      return await openOne(store, r.handle, branch, goes(r));
    } catch {
      return { state: "problem", text: "The connection broke off. Press the button again to go on." };
    }
  };

  /** In steps of a second, so that "Stop" works while we wait. */
  async function waitForShopify() {
    setWaiting(true);
    for (let s = 0; s < BUSY_WAIT && !stop.current; s++) await new Promise((r) => setTimeout(r, 1000));
    setWaiting(false);
  }

  async function start() {
    stop.current = false;
    // A piece is in the shop that gets it first, so the order matters.
    const ours = new Map(todo.flatMap((r) => brands.filter((b) => b.id === goes(r)).map((b) => [r.handle, b] as const)));
    for (const r of way === "brand" ? brandOrder(todo, goes) : openingOrder(todo, ours)) {
      if (stop.current) break;
      setNow(r.handle);
      let result = await ask(r);
      for (let i = 0; i < BUSY_TRIES && isBusy(result) && !stop.current; i++) {
        await waitForShopify();
        if (!stop.current) result = await ask(r);
      }
      setDone((d) => ({ ...d, [r.handle]: result }));
      if (isBusy(result)) break; // the others would hear the same
    }
    setNow(null);
    await allOpened();
  }

  const setAll = (on: boolean) => setTicked(on ? new Set(free.map((r) => r.handle)) : new Set());

  return (
    <div className="space-y-5">
      <div className="card space-y-4">
        {branches.length > 1 && (
          <div>
            <label className="label" htmlFor="branch">Where are the pieces?</label>
            <select id="branch" className="input min-h-[44px] max-w-sm" value={branch} disabled={Boolean(now)} onChange={(e) => setBranch(e.target.value)}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
        )}
        {brands.length > 0 && !now && todo.length > 0 && (
          <fieldset>
            <legend className="label">What are your shops?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {([["brand", "Your brands", "A few full shops"], ["collection", "Each collection its own", "Many small shops"]] as const).map(([value, name, says]) => (
                <label key={value} className="flex min-h-[56px] cursor-pointer items-center gap-3 rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-50 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                  <input type="radio" name="way" checked={way === value} onChange={() => (setWay(value), setChosen({}))} className="h-5 w-5 shrink-0" />
                  <span><span className="block font-medium text-ink-900">{name}</span><span className="block text-stone-600">{says}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <p role="status" className="text-sm leading-relaxed text-stone-700">
          {waiting
            ? "Shopify asks us to wait a minute. We go on by ourselves. Keep this page open."
            : now
            ? `Bringing in “${rows.find((r) => r.handle === now)?.title}”. ${opened} ${opened === 1 ? "collection is" : "collections are"} in, ${todo.length} to go. Keep this page open.`
            : opened > 0 || wrong > 0
              ? `${opened} ${opened === 1 ? "collection is" : "collections are"} in your shops.${wrong > 0 ? ` ${wrong} didn't work: see below, and press the button again.` : ""}`
              : `${todo.length} ${todo.length === 1 ? "collection is" : "collections are"} ticked. Their pieces go on the marketplace and follow Shopify from then on.`}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {now ? (
            <button type="button" className="btn-secondary min-h-[48px]" onClick={() => (stop.current = true)}>Stop after this one</button>
          ) : opened > 0 && todo.length === 0 ? null : (
            <button type="button" className="btn-primary min-h-[48px] w-full px-6 sm:w-auto" disabled={todo.length === 0} onClick={start}>
              {opened > 0 || wrong > 0 ? `Go on with ${todo.length}` : `Bring in ${todo.length} ${todo.length === 1 ? "collection" : "collections"}`}
            </button>
          )}
          {!now && opened > 0 && <Link href="/inventory/marketplace/logins" className={`${todo.length === 0 ? "btn-primary" : "btn-secondary"} min-h-[48px]`}>Next: shop logins</Link>}
        </div>
      </div>

      <section className="card" aria-labelledby="collections">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4">
          <h2 id="collections" className="section-title">Collections</h2>
          {!now && (
            <span className="flex gap-4 text-sm font-medium">
              <button type="button" className="min-h-[44px] text-brand-700 underline" onClick={() => setAll(true)}>Tick all</button>
              <button type="button" className="min-h-[44px] text-brand-700 underline" onClick={() => setAll(false)}>Tick none</button>
            </span>
          )}
        </div>
        <ul className="divide-y divide-stone-100">
          {rows.map((r) => {
            const said = done[r.handle];
            const closed = r.never || isOpen(r);
            return (
              <li key={r.handle}>
                <label className={`flex min-h-[56px] items-start gap-3 py-3 text-sm ${closed ? "" : "cursor-pointer"}`}>
                  <input
                    type="checkbox"
                    className="mt-0.5 h-5 w-5 shrink-0"
                    checked={isOpen(r) || ticked.has(r.handle)}
                    disabled={closed || Boolean(now)}
                    onChange={(e) =>
                      setTicked((t) => {
                        const next = new Set(t);
                        if (e.target.checked) next.add(r.handle);
                        else next.delete(r.handle);
                        return next;
                      })
                    }
                  />
                  <span className="min-w-0">
                    <span className="block font-medium text-ink-900 [overflow-wrap:anywhere]">
                      {r.title}
                      {r.count !== null && <span className="font-normal text-stone-600"> · {r.count}</span>}
                    </span>
                    <span className={`block leading-relaxed ${said?.state === "open" || r.shop ? "text-green-800" : said?.state === "problem" ? "text-red-700" : "text-stone-600"}`}>
                      {now === r.handle
                        ? waiting ? "Waiting for Shopify…" : "Bringing it in…"
                        : said?.state === "open"
                          ? `${said.pieces} ${said.pieces === 1 ? "piece" : "pieces"} now in ${said.name}`
                          : said
                            ? said.text
                            : r.shop
                              ? `In ${r.shop}`
                              : r.why}
                    </span>
                  </span>
                </label>
                {!closed && !said && ticked.has(r.handle) && (
                  <div className="pb-3 pl-8">
                    <label className="sr-only" htmlFor={`into-${r.handle}`}>{r.title} goes into</label>
                    <select id={`into-${r.handle}`} value={goes(r)} disabled={Boolean(now)} onChange={(e) => setChosen((c) => ({ ...c, [r.handle]: e.target.value }))} className="input min-h-[44px] max-w-sm">
                      <option value={MAIN_SHOP}>{mainShop} (main shop)</option>
                      {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                      <option value={OWN_SHOP}>A shop of its own</option>
                    </select>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
