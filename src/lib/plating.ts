/**
 * The owner's jewellery is 925 sterling silver, plain or plated in one of three
 * colours. Shopify calls those four by the colour alone ("Yellow Gold"); here a
 * buyer reads what it is, so that nobody takes plating for solid gold.
 */
export type Finish = "SILVER" | "YELLOW" | "ROSE" | "WHITE";

export const FINISHES: Record<Finish, { label: string; words: string }> = {
  SILVER: { label: "Plain silver", words: "sterling silver" },
  YELLOW: { label: "Yellow gold", words: "sterling silver, yellow gold plated" },
  ROSE: { label: "Rose gold", words: "sterling silver, rose gold plated" },
  // Rhodium is what makes white gold white. It isn't gold, so it keeps its name.
  WHITE: { label: "White rhodium", words: "sterling silver, white rhodium plated" },
};
export const ALL_FINISHES = Object.keys(FINISHES) as Finish[];

const NAMES: Record<string, Finish> = { silver: "SILVER", "sterling silver": "SILVER", "yellow gold": "YELLOW", gold: "YELLOW", "rose gold": "ROSE", rhodium: "WHITE", "white gold": "WHITE" };

/**
 * The finish of each choice, in the same order; null when these choices are
 * anything else (sizes, stones, solid metals). Something has to say silver:
 * one of the choices, or the piece's own metal.
 */
export function finishesOf(names: string[], metal: string | null): Finish[] | null {
  const found = names.map((name) => NAMES[name.toLowerCase().replace(/[\s-]+plated$/, "").replace(/\s+/g, " ").trim()]);
  if (found.length < 2 || found.some((f) => !f) || new Set(found).size < found.length) return null;
  return found.includes("SILVER") || /silver/i.test(metal ?? "") ? found : null;
}
