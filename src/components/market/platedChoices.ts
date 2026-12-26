import { startsAt } from "@/lib/choices";
import type { PublicItem } from "@/lib/storefront";
import { formatMoney } from "@/lib/utils";
import type { PlatedChoice } from "./OnThePiece";

/** The choices of a silver piece for the swatches, the plain one first; null when it has other choices or none. */
export function platedChoices(item: Pick<PublicItem, "choices" | "finishes">): PlatedChoice[] | null {
  if (!item.finishes) return null;
  const differ = startsAt(item.choices);
  const all = item.choices.map((c, i): PlatedChoice => ({ value: c.name, finish: item.finishes![i], note: differ && c.price ? formatMoney(c.price.amount, c.price.currency) : undefined }));
  return [...all.filter((c) => c.finish === "SILVER"), ...all.filter((c) => c.finish !== "SILVER")];
}
