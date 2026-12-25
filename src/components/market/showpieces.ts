import type { Hue } from "@/lib/gemColour";

/**
 * The twelve stones of the marketplace's front page. They are computer-made
 * (public/market/gem), so never use these files as a listing's photo, and
 * never call one of them a piece for sale. `label` is the sample stone label.
 */
export type Showpiece = { key: string; name: string; word?: string; hue: Hue; label: { weight: string; cut: string; treatment: string | null; origin: string | null; report: string }; fact: string };

/** How many of them the front page offers at once: today's and the ones that come next. */
export const ON_OFFER = 7;

/** The front page opens on another stone each day, by the date in Colombo, so it is new to someone who comes back. */
export function stoneOfTheDay(now: Date): number {
  const day = Math.floor((now.getTime() + 5.5 * 3_600_000) / 86_400_000);
  return day % SHOWPIECES.length;
}

/** In the order of the days, so that no day looks like the day before. One for each hue of the colour chart. */
export const SHOWPIECES: Showpiece[] = [
  { key: "sapphire", name: "Sapphire", hue: "blue", label: { weight: "3.12 ct", cut: "Oval", treatment: "Heated", origin: "Sri Lanka", report: "Yes" }, fact: "Sapphire is corundum. Traces of iron and titanium turn it blue." },
  { key: "mandarin", name: "Mandarin garnet", word: "Mandarin", hue: "orange", label: { weight: "3.40 ct", cut: "Cushion", treatment: "Untreated", origin: "Namibia", report: "Yes" }, fact: "Mandarin garnet is spessartine. Manganese makes it orange." },
  { key: "emerald", name: "Emerald", hue: "green", label: { weight: "4.38 ct", cut: "Emerald cut", treatment: "Minor oil", origin: "Colombia", report: "Yes" }, fact: "Emerald is beryl, coloured by chromium or vanadium." },
  { key: "rhodolite", name: "Rhodolite", hue: "magenta", label: { weight: "2.95 ct", cut: "Octagon", treatment: "Untreated", origin: "Tanzania", report: "None shown" }, fact: "Rhodolite is a garnet, between pyrope and almandine." },
  { key: "yellow", name: "Yellow sapphire", word: "Yellow", hue: "yellow", label: { weight: "5.20 ct", cut: "Cushion", treatment: "Heated", origin: null, report: "None shown" }, fact: "Yellow sapphire is corundum too, coloured mostly by iron." },
  { key: "tanzanite", name: "Tanzanite", hue: "violet", label: { weight: "4.10 ct", cut: "Trillion", treatment: "Heated", origin: "Tanzania", report: "Yes" }, fact: "Tanzanite is zoisite, mined in one small part of Tanzania." },
  { key: "ruby", name: "Ruby", hue: "red", label: { weight: "2.04 ct", cut: "Cushion", treatment: null, origin: "Mozambique", report: "Stated by seller" }, fact: "Ruby is corundum, like sapphire. Chromium makes it red." },
  { key: "aquamarine", name: "Aquamarine", hue: "teal", label: { weight: "5.60 ct", cut: "Emerald cut", treatment: "Heated", origin: "Brazil", report: "Stated by seller" }, fact: "Aquamarine is beryl, like emerald. Iron makes it blue." },
  { key: "padparadscha", name: "Padparadscha", hue: "peach", label: { weight: "1.86 ct", cut: "Oval", treatment: "Unheated", origin: "Sri Lanka", report: "Yes" }, fact: "Padparadscha is a sapphire that is pink and orange at once." },
  { key: "alexandrite", name: "Alexandrite", hue: "purple", label: { weight: "1.72 ct", cut: "Oval", treatment: "Untreated", origin: "Sri Lanka", report: "Yes" }, fact: "Alexandrite looks green by day and red by lamplight." },
  { key: "tsavorite", name: "Tsavorite", hue: "lime", label: { weight: "1.45 ct", cut: "Round", treatment: "Unheated", origin: "Kenya", report: "Yes" }, fact: "Tsavorite is a green garnet from East Africa." },
  { key: "spinel", name: "Spinel", hue: "pink", label: { weight: "2.71 ct", cut: "Pear", treatment: "Unheated", origin: "Tanzania", report: "None shown" }, fact: "For centuries, red spinel was taken for ruby." },
];
