/** US ring sizes with the inside width in millimetres, as on the shops' own ring size guide. */
export const RING_SIZES: readonly (readonly [size: string, mm: string])[] = [
  ["3", "14.0"], ["3.5", "14.4"], ["4", "14.8"], ["4.5", "15.2"], ["5", "15.6"], ["5.5", "16.0"], ["6", "16.45"], ["6.5", "16.9"],
  ["7", "17.3"], ["7.5", "17.7"], ["8", "18.2"], ["8.5", "18.6"], ["9", "19.0"], ["9.5", "19.4"], ["10", "19.8"], ["10.5", "20.2"],
  ["11", "20.6"], ["11.5", "21.0"], ["12", "21.4"], ["12.5", "21.8"], ["13", "22.2"], ["13.5", "22.6"],
];
/** The buyer doesn't know their size: the shop asks before it makes or sends the ring. */
export const RING_SIZE_UNSURE = "ask";

/** What the shop reads on the order. Null when nothing from the list was chosen. */
export function ringSizeWords(chosen: unknown): string | null {
  if (chosen === RING_SIZE_UNSURE) return "Not sure: please ask me before you make or send it";
  const found = RING_SIZES.find(([size]) => size === chosen);
  return found ? `US ${found[0]} (${found[1]} mm inside)` : null;
}
