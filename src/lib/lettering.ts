import "server-only";
import { cleanLettering, type DrawnDesign } from "./nameNecklace";
import { drawNecklaceDesign, drawNecklaceDesigns } from "./nameNecklaceOutlines";
import { tooMany, visitor } from "./visitorLimit";

/** What a buyer typed, in every design that has its letters; or why there is no drawing. */
export type Lettering = { text: string; designs: DrawnDesign[]; problem: string | null };

/** Whole numbers are enough on a screen, and a third of the size. */
const forScreen = ({ number, fontName, path, width, height }: DrawnDesign): DrawnDesign => ({ number, fontName, path: path.replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n)))), width, height });

export const lettersOf = (text: string) => drawNecklaceDesigns(text).filter((d) => d.path).map(forScreen);

/** For a stranger's own words: a long name takes the server a second, so nobody can ask for one after the other. */
export async function letteringFor(typed: string): Promise<Lettering> {
  const text = cleanLettering(typed);
  if (!text) return { text, designs: [], problem: null };
  if (tooMany(`necklace ${await visitor()}`, 60) || tooMany("necklace everyone", 60, 60_000)) return { text, designs: [], problem: "That is a lot of names. Please try again a little later." };
  const designs = lettersOf(text);
  return { text, designs, problem: designs.length === 0 ? "We can't draw these letters here. The shop still gets them as you typed them." : null };
}

/** The one design a buyer chose, for the pages of an order. */
export function chosenLettering(text: string, number: number | null): DrawnDesign | null {
  const design = number === null ? null : drawNecklaceDesign(text, number);
  return design?.path ? forScreen(design) : null;
}

/** What goes into an order: the letters, and the design if it is one that has them. */
export function orderedLettering(typed: unknown, design: unknown): { text: string; design: number | null } | null {
  const text = cleanLettering(typeof typed === "string" ? typed : "");
  if (!text) return null;
  const number = typeof design === "string" && /^\d{1,2}$/.test(design) ? Number(design) : null;
  return { text, design: chosenLettering(text, number) ? number : null };
}
