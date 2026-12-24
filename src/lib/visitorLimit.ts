import "server-only";
import { headers } from "next/headers";

// In memory, like the sign-in limiter: enough for one server, on top of the
// limits kept in the database (per address, per ticket, and per day).
const HOUR = 60 * 60 * 1000;
const seen = new Map<string, number[]>();

/** Counts this try, and says whether there were more than `most` within the last `within` (an hour at the longest). */
export function tooMany(what: string, most: number, within: number = HOUR) {
  const now = Date.now();
  if (seen.size > 5000) for (const [key, times] of seen) if (times.every((t) => now - t > HOUR)) seen.delete(key);
  const times = (seen.get(what) ?? []).filter((t) => now - t < within);
  times.push(now);
  seen.set(what, times);
  return times.length > most;
}

/** The address nginx saw. Not the first x-forwarded-for entry: a visitor can write that one themselves. */
export async function visitor() {
  const h = await headers();
  return h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}
