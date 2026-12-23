/**
 * Pure weight and money maths for recutting — no database, no "server-only",
 * so it is unit-tested directly (src/lib/__tests__/recutMath.test.ts) and
 * shared by the receive-back form's live preview and the server action that
 * actually applies it.
 */

/** Carat weights are kept to 3 decimals (a 0.005 ct difference matters on a small stone). */
export function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/** Cost per carat, or null when there is no usable weight (never divides by zero). */
export function perCarat(amount: number, carats: number | null | undefined): number | null {
  if (!carats || carats <= 0) return null;
  return round2(amount / carats);
}

export type RecutWeightCheck =
  | { ok: true; overridden: boolean }
  | { ok: false; needsOverride: boolean; error: string };

/**
 * A stone comes back from a cutter lighter, never heavier. New weight must be
 * above zero, and at most the weight sent — unless the user explicitly
 * confirms the unusual figure AND says why (a mis-weighed send, a different
 * scale), in which case it is accepted and the reason is kept on the job.
 */
export function checkRecutWeights(
  weightSent: number,
  weightReceived: number,
  override?: { confirmed: boolean; reason?: string | null },
): RecutWeightCheck {
  if (!Number.isFinite(weightReceived) || weightReceived <= 0) {
    return { ok: false, needsOverride: false, error: "Enter the new weight — it must be more than 0 ct." };
  }
  if (weightReceived <= weightSent) return { ok: true, overridden: false };
  if (!override?.confirmed) {
    return {
      ok: false,
      needsOverride: true,
      error: `The new weight (${round3(weightReceived)} ct) is more than the weight sent (${round3(weightSent)} ct). A recut stone comes back lighter — check the figure, or confirm it and give a reason.`,
    };
  }
  if (!override.reason || override.reason.trim().length < 3) {
    return { ok: false, needsOverride: true, error: "Give a short reason for recording a weight above the weight sent." };
  }
  return { ok: true, overridden: true };
}

export type RecutOutcome = {
  weightLost: number;
  lossPercent: number;
  costAfter: number;
  costPerCaratBefore: number | null;
  costPerCaratAfter: number | null;
};

/**
 * What receiving a stone back does to its numbers: weight lost, the fee
 * capitalised into cost (cost goes UP by the fee — the stone is worth what was
 * paid for it plus what was spent improving it), and cost per carat before
 * and after (it rises twice over: more cost, fewer carats).
 */
export function recutOutcome(input: { weightSent: number; weightReceived: number; costBefore: number; fee: number }): RecutOutcome {
  const weightLost = round3(input.weightSent - input.weightReceived);
  const costAfter = round2(input.costBefore + Math.max(input.fee, 0));
  return {
    weightLost,
    lossPercent: input.weightSent > 0 ? Math.round((weightLost / input.weightSent) * 1000) / 10 : 0,
    costAfter,
    costPerCaratBefore: perCarat(input.costBefore, input.weightSent),
    costPerCaratAfter: perCarat(costAfter, input.weightReceived),
  };
}

/** RC-001, RC-002 … RC-999, RC-1000. `existing` is every job number the business already has. */
export function nextJobNumber(prefix: string, existing: string[]): string {
  let max = 0;
  for (const n of existing) {
    const m = n.match(new RegExp(`^${prefix}-(\\d+)$`));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}
