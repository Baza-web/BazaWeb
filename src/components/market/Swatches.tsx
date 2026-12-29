import { FINISHES, type Finish } from "@/lib/plating";

/** Light, body, shade, shine and foot of each metal. */
const METAL: Record<Finish, [string, string, string, string, string]> = {
  SILVER: ["#ffffff", "#c3ccd8", "#7f8a99", "#f4f7fb", "#97a2b1"],
  YELLOW: ["#fff8dc", "#ecc766", "#a97a1c", "#fff0bb", "#c4932f"],
  ROSE: ["#fff0ea", "#e9b29c", "#a5644d", "#ffe0d4", "#c98972"],
  WHITE: ["#ffffff", "#e6e8ec", "#a6abb3", "#ffffff", "#c3c7ce"],
};

/** The shine of a metal, for a drawing filled with `url(#id)`. */
export function MetalShine({ id, finish }: { id: string; finish: Finish }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0.25" y2="1">
        {[0, 0.34, 0.5, 0.62, 1].map((offset, i) => <stop key={offset} offset={offset} stopColor={METAL[finish][i]} />)}
      </linearGradient>
    </defs>
  );
}

/** Plain silver or one of the plated colours, to choose. `note` under each: what it costs, where that differs. */
export function Swatches({ options, chosen, onChoose, name }: { options: { finish: Finish; value: string; note?: string }[]; chosen: string; onChoose: (value: string) => void; name: string }) {
  const noted = options.some((o) => o.note);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-[15px] font-bold">
        Sterling silver <span className="font-normal text-paper-muted">(plain, or plated in a colour)</span>
      </legend>
      <div className={`grid gap-2 ${noted ? "grid-cols-2" : "grid-cols-4"}`}>
        {options.map((o) => (
          <label key={o.value} className="relative flex min-h-[44px] cursor-pointer flex-col items-center justify-start rounded-lg border border-paper-line bg-paper-field px-1 pb-2 pt-2.5 text-center has-[:checked]:border-gem has-[:checked]:ring-1 has-[:checked]:ring-gem has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-paper-blue hover:border-gem">
            <input type="radio" name={name} value={o.value} checked={o.value === chosen} onChange={() => onChoose(o.value)} className="sr-only" />
            <span aria-hidden="true" className="h-7 w-7 rounded-full border border-paper-line" style={{ background: `linear-gradient(145deg, ${METAL[o.finish].map((c, i) => `${c} ${[0, 34, 52, 66, 100][i]}%`).join(", ")})` }} />
            <span className="mt-1.5 text-[14px] leading-tight">{FINISHES[o.finish].label}</span>
            {o.note && <span className="mt-0.5 text-[14px] leading-tight text-paper-muted">{o.note}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
