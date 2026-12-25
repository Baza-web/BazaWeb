import { WEIGHTS } from "@/lib/marketSearch";
import { PRIMARY } from "./look";

const pick = "h-12 min-w-0 flex-1 basis-[9.5rem] cursor-pointer rounded-lg border border-paper-line bg-paper-page px-4 text-base font-medium text-paper-ink focus:outline-none focus:ring-2 focus:ring-paper-blue";

/** The search on the front page. A plain form: it works before any script has loaded, and every part may stay as it is. */
export function StoneRequest() {
  return (
    <form action="/" role="search" className="rounded-2xl border border-paper-line bg-paper-field p-2.5 text-paper-ink lg:flex lg:items-center lg:gap-2">
      <input type="search" name="q" maxLength={80} aria-label="Stone, colour, origin or shop" placeholder="A stone, a colour, an origin" className="h-14 w-full min-w-0 rounded-lg lg:flex-1 border-0 bg-transparent px-4 text-lg placeholder:text-paper-muted focus:outline-none focus:ring-2 focus:ring-paper-blue" />
      <div className="mt-1 flex flex-wrap gap-2 lg:mt-0 lg:flex-[1.7] lg:flex-nowrap">
        <select name="weight" aria-label="Weight" defaultValue="" className={pick}>
          <option value="">any weight</option>
          {WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
        </select>
        <select name="untreated" aria-label="Treatment" defaultValue="" className={pick}>
          <option value="">treated or not</option>
          <option value="1">not treated</option>
        </select>
        <select name="certified" aria-label="Lab certificate" defaultValue="" className={pick}>
          <option value="">any report</option>
          <option value="1">with a lab report</option>
        </select>
        <button type="submit" className={`${PRIMARY} grow basis-[9.5rem] whitespace-nowrap`}>Show the stones</button>
      </div>
    </form>
  );
}
