"use server";

import { requireSessionOrRedirect } from "@/lib/auth";
import { canUseNameNecklaces } from "@/lib/rbac";
import { cleanNecklaceName, type NecklaceDesign } from "@/lib/nameNecklace";
import { canDrawName, drawNecklaceDesign, drawNecklaceDesigns } from "@/lib/nameNecklaceOutlines";
import { MAX_NECKLACE_LIST } from "@/lib/necklaceSheet";

/**
 * Drawings for the list of customers. Nothing is stored: the list itself is
 * kept in the browser, and the server only draws. Refused people get nothing.
 */
async function mayDraw() {
  return canUseNameNecklaces((await requireSessionOrRedirect()).roles);
}

/** Which of these names at least one design can write. */
export async function drawableNames(names: string[]): Promise<boolean[]> {
  if (!(await mayDraw()) || !Array.isArray(names)) return [];
  return names.slice(0, MAX_NECKLACE_LIST).map((name) => canDrawName(cleanNecklaceName(String(name))));
}

/** The chosen design of several names at once, in the order asked. */
export async function drawChosen(wanted: { name: string; design: number }[]): Promise<(NecklaceDesign | null)[]> {
  if (!(await mayDraw()) || !Array.isArray(wanted)) return [];
  return wanted.slice(0, MAX_NECKLACE_LIST).map((w) => drawNecklaceDesign(cleanNecklaceName(String(w?.name)), Number(w?.design)));
}

/** Every design that can write this name, for the picture the client chooses from. */
export async function drawForClient(name: string): Promise<NecklaceDesign[]> {
  if (!(await mayDraw())) return [];
  return drawNecklaceDesigns(cleanNecklaceName(String(name))).filter((d) => d.path);
}
