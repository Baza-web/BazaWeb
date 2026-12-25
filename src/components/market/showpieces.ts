import type { Hue } from "@/lib/gemColour";

/**
 * The seven stones on the marketplace's front page. They are computer-made
 * (public/market/gem), so never use these files as a listing's photo, and
 * never call one of them a piece for sale. `label` is the sample stone label.
 */
export type Showpiece = { key: string; name: string; word?: string; hue: Hue; label: { weight: string; cut: string; treatment: string | null; origin: string | null; report: string }; fact: string };

/** The front page opens on another stone each day, by the date in Colombo, so it is new to someone who comes back. */
export function stoneOfTheDay(now: Date): number {
  const day = Math.floor((now.getTime() + 5.5 * 3_600_000) / 86_400_000);
  return day % SHOWPIECES.length;
}

export const SHOWPIECES: Showpiece[] = [
  { key: "sapphire", name: "Sapphire", hue: "blue", label: { weight: "3.12 ct", cut: "Oval", treatment: "Heated", origin: "Sri Lanka", report: "Yes" }, fact: "Sapphire is corundum. Traces of iron and titanium turn it blue." },
  { key: "ruby", name: "Ruby", hue: "red", label: { weight: "2.04 ct", cut: "Cushion", treatment: null, origin: "Mozambique", report: "Stated by seller" }, fact: "Ruby is corundum, like sapphire. Chromium makes it red." },
  { key: "emerald", name: "Emerald", hue: "green", label: { weight: "4.38 ct", cut: "Emerald cut", treatment: "Minor oil", origin: "Colombia", report: "Yes" }, fact: "Emerald is beryl, coloured by chromium or vanadium." },
  { key: "padparadscha", name: "Padparadscha", hue: "peach", label: { weight: "1.86 ct", cut: "Oval", treatment: "Unheated", origin: "Sri Lanka", report: "Yes" }, fact: "Padparadscha is a sapphire that is pink and orange at once." },
  { key: "yellow", name: "Yellow sapphire", word: "Yellow", hue: "yellow", label: { weight: "5.20 ct", cut: "Cushion", treatment: "Heated", origin: null, report: "None shown" }, fact: "Yellow sapphire is corundum too, coloured mostly by iron." },
  { key: "spinel", name: "Spinel", hue: "pink", label: { weight: "2.71 ct", cut: "Pear", treatment: "Unheated", origin: "Tanzania", report: "None shown" }, fact: "For centuries, red spinel was taken for ruby." },
  { key: "tsavorite", name: "Tsavorite", hue: "lime", label: { weight: "1.45 ct", cut: "Round", treatment: "Unheated", origin: "Kenya", report: "Yes" }, fact: "Tsavorite is a green garnet from East Africa." },
];
