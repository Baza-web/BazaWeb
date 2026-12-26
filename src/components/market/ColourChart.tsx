import Link from "next/link";
import { DEPTHS, HUES, colourLabel, colourParam, gemColour, hueLabel, type GemColour } from "@/lib/gemColour";
import type { MarketplaceListing } from "@/lib/storefront";
import { marketHref, type MarketQuery } from "@/lib/marketSearch";
import { ScrollToCurrent } from "./ScrollToCurrent";

/**
 * Tap a colour, see the stones of that colour and its neighbours. The stones in
 * the picture are drawings; a hue nobody has a stone of today is pale and can't be tapped.
 */
export function ColourChart({ listings, query, chosen = null, preview = false }: { listings: MarketplaceListing[]; query?: MarketQuery; chosen?: GemColour | null; preview?: boolean }) {
  const pieces = new Map<string, number>();
  for (const l of listings) {
    const hue = gemColour(l)?.hue;
    if (hue) pieces.set(hue, (pieces.get(hue) ?? 0) + 1);
  }
  const href = (colour: GemColour) => (query ? marketHref("/", { ...query, all: false }, { colour }) : `/?colour=${colourParam(colour)}`);
  return (
    <>
      <ScrollToCurrent label="Colour chart" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="relative w-[912px] lg:w-full">
          <div className="grid grid-cols-12" aria-hidden="true">
            {HUES.map((hue) => (
              <span key={hue} className="pb-2 pl-3 text-[15px] font-semibold">
                {hueLabel(hue)}
                {pieces.has(hue) && <span className="ml-1 font-normal text-paper-muted">{pieces.get(hue)}</span>}
              </span>
            ))}
          </div>
          <div className="daylight relative overflow-hidden rounded-2xl border border-paper-line bg-paper-field">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/market/colour-chart.webp" alt="" width={2040} height={510} className="block h-auto w-full" />
            <ul className="absolute inset-0 grid grid-cols-12 grid-rows-3">
              {DEPTHS.flatMap((depth) =>
                HUES.map((hue) => {
                  const here = chosen?.hue === hue && (chosen.depth ?? "medium") === depth;
                  const count = pieces.get(hue) ?? 0;
                  return (
                    <li key={`${hue}-${depth}`} className="border-b border-r border-paper-line">
                      {count > 0 || here ? (
                        <Link
                          href={href({ hue, depth })}
                          aria-current={here ? "true" : undefined}
                          aria-label={`${colourLabel({ hue, depth })}, ${count === 1 ? "1 piece" : `${count} pieces`} in ${hue}`}
                          className={`block h-full w-full outline-offset-[-4px] ${here ? "ring-4 ring-inset ring-paper-ink" : "hover:ring-4 hover:ring-inset hover:ring-paper-blue"}`}
                        />
                      ) : (
                        !preview && <span className="block h-full w-full bg-[#ffffffbf]" />
                      )}
                    </li>
                  );
                }),
              )}
            </ul>
          </div>
        </div>
      </ScrollToCurrent>
      <p className="mt-3 text-[15px] text-paper-muted">
        {preview ? "When the first stones arrive, you can tap a colour here." : "Light at the top, deep at the bottom. By the colour the seller wrote, so a way to look around, not a colour grade."}
      </p>
    </>
  );
}
