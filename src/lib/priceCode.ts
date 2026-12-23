/**
 * Price code and per-carat price maths — pure (no database, no "server-only")
 * so both are unit-tested directly (src/lib/__tests__/priceCode.test.ts) and
 * shared by the item page, the item form and the price-code setting.
 *
 * A price code lets a shop write a stone's cost on its tag or packet in a
 * form customers cannot read: the business picks a ten-letter word with no
 * repeated letter, and each letter stands for a digit — 1st letter = 1,
 * 2nd = 2, … 9th = 9, 10th = 0.
 */

export const PRICE_CODE_LENGTH = 10;

/** Upper-case, with spaces and hyphens removed — what is stored and what is compared. */
export function normaliseCodeWord(input: string | null | undefined): string {
  return (input ?? "").replace(/[\s-]+/g, "").toUpperCase();
}

export type CodeWordCheck = { ok: true; word: string } | { ok: false; error: string };

/** A usable code word is exactly ten letters A–Z, none of them used twice. */
export function checkCodeWord(input: string | null | undefined): CodeWordCheck {
  const word = normaliseCodeWord(input);
  if (!word) return { ok: false, error: "Enter a code word." };
  if (!/^[A-Z]+$/.test(word)) return { ok: false, error: "Use letters A to Z only — no numbers or symbols." };
  if (word.length !== PRICE_CODE_LENGTH) {
    return { ok: false, error: `The code word must have exactly ${PRICE_CODE_LENGTH} letters — this one has ${word.length}.` };
  }
  const repeated = [...new Set([...word].filter((letter, i) => word.indexOf(letter) !== i))];
  if (repeated.length > 0) {
    return { ok: false, error: `Each letter can be used only once — ${repeated.join(", ")} ${repeated.length === 1 ? "is" : "are"} repeated.` };
  }
  return { ok: true, word };
}

/** The letter for each digit, in reading order 1,2,…,9,0 — for showing the key on the setting page. */
export function priceCodeKey(word: string): { digit: string; letter: string }[] {
  const check = checkCodeWord(word);
  if (!check.ok) return [];
  return [...check.word].map((letter, i) => ({ digit: String((i + 1) % 10), letter }));
}

/**
 * Writes an amount in the business's price code. The amount is rounded to the
 * nearest whole unit first (a code carries no cents). Returns null — show
 * nothing — when there is no valid code word or no usable amount.
 */
export function encodePriceCode(amount: number | null | undefined, word: string | null | undefined): string | null {
  const check = checkCodeWord(word);
  if (!check.ok) return null;
  if (amount === null || amount === undefined || !Number.isFinite(amount) || amount < 0) return null;
  const whole = Math.round(amount);
  if (!Number.isSafeInteger(whole)) return null;
  // Digit d is at position d-1, and 0 is the tenth letter.
  return [...String(whole)].map((d) => check.word[(Number(d) + 9) % 10]).join("");
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/** Price per carat from a total, or null without a usable weight (never divides by zero). */
export function pricePerCarat(total: number | null | undefined, carats: number | null | undefined): number | null {
  if (total === null || total === undefined || !Number.isFinite(total)) return null;
  if (!carats || !Number.isFinite(carats) || carats <= 0) return null;
  return round2(total / carats);
}

/** Total price from a per-carat price, or null without a usable weight. */
export function totalFromPerCarat(perCarat: number | null | undefined, carats: number | null | undefined): number | null {
  if (perCarat === null || perCarat === undefined || !Number.isFinite(perCarat)) return null;
  if (!carats || !Number.isFinite(carats) || carats <= 0) return null;
  return round2(perCarat * carats);
}

/**
 * Margin as a share of the selling price: (selling − cost) ÷ selling × 100,
 * to one decimal. Null when there is no selling price to compare against.
 * Negative when the item is priced below cost.
 */
export function marginPercent(cost: number | null | undefined, selling: number | null | undefined): number | null {
  if (cost === null || cost === undefined || !Number.isFinite(cost)) return null;
  if (!selling || !Number.isFinite(selling) || selling <= 0) return null;
  return Math.round(((selling - cost) / selling) * 1000) / 10;
}
