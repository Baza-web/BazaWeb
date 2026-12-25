import "server-only";
import type { NecklaceName } from "@prisma/client";
import { db } from "./db";
import { formatMm } from "./nameNecklace";
import type { NecklaceLists, NecklaceRow } from "./necklaceSheet";

/** How many printed ones the page shows, newest first. Older ones stay in the database. */
const SHOW_PRINTED = 60;

const toRow = (n: NecklaceName): NecklaceRow => ({
  id: n.id, name: n.name, design: n.design, widthMm: formatMm(n.widthMm), making: n.making === "engraving" ? "engraving" : "crafting", note: n.note,
});

/** The signed-in business's list, the same for everyone in it. */
export async function necklaceLists(): Promise<NecklaceLists> {
  const [rows, printed] = await Promise.all([
    db.necklaceName.findMany({ where: { printedAt: null }, orderBy: [{ listedAt: "asc" }, { id: "asc" }] }),
    db.necklaceName.findMany({ where: { printedAt: { not: null } }, orderBy: [{ printedAt: "desc" }, { listedAt: "asc" }], take: SHOW_PRINTED }),
  ]);
  return { rows: rows.map(toRow), printed: printed.map(toRow) };
}
