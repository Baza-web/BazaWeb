"use server";

import { letteringFor, type Lettering } from "@/lib/lettering";

/** Open to everybody, like the pages it is on: it reads nothing and saves nothing, and is limited per visitor. */
export async function drawLettering(typed: string): Promise<Lettering> {
  return letteringFor(typeof typed === "string" ? typed.slice(0, 100) : "");
}
