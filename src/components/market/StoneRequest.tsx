import { WEIGHTS } from "@/lib/marketSearch";
import { PRIMARY } from "./look";

const blank = "h-11 max-w-full border-0 border-b-2 border-paper-ink bg-transparent px-1 font-label font-bold text-paper-ink focus:outline-none focus:ring-2 focus:ring-paper-blue";

/** The search, said the way a buyer says it to a dealer. A plain form: every blank may stay as it is. */
export function StoneRequest() {
  return (
    <form action="/" role="search" className="bg-white p-4 text-paper-ink sm:p-6 lg:shadow-[10px_10px_0_#123a7c]">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-label text-lg sm:text-[21px]">
        <span>I am looking for</span>
        <input type="search" name="q" maxLength={80} aria-label="Stone, colour, origin or shop" placeholder="blue sapphire" className={`${blank} w-[17ch] min-w-0 grow placeholder:font-normal placeholder:text-paper-muted sm:grow-0`} />
        <span>of</span>
        <select name="weight" aria-label="Weight" defaultValue="" className={blank}>
          <option value="">any weight</option>
          {WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
        </select>
        <select name="untreated" aria-label="Treatment" defaultValue="" className={blank}>
          <option value="">treated or not</option>
          <option value="1">not treated</option>
        </select>
        <select name="certified" aria-label="Lab certificate" defaultValue="" className={blank}>
          <option value="">with or without a report</option>
          <option value="1">with a lab report</option>
        </select>
      </div>
      <button type="submit" className={`${PRIMARY} mt-4 w-full sm:w-auto`}>Show the stones</button>
    </form>
  );
}
