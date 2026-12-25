"use server";

import { requireSessionOrRedirect } from "@/lib/auth";
import { db } from "@/lib/db";
import { canUseNameNecklaces } from "@/lib/rbac";
import { MAX_NECKLACE_NAME, cleanNecklaceName, type NecklaceDesign } from "@/lib/nameNecklace";
import { NECKLACE_DESIGN_NAMES, canDrawName, drawNecklaceDesign, drawNecklaceDesigns } from "@/lib/nameNecklaceOutlines";
import { necklaceLists } from "@/lib/necklaceList";
import { MAX_NECKLACE_LIST, readNecklaceEdit, readNecklaceRows, type NecklaceEdit, type NecklaceLists } from "@/lib/necklaceSheet";
import { requireCurrentBusinessId } from "@/lib/tenantContext";

/**
 * The list of customers, shared by everyone in the business who sells or
 * makes name necklaces, and the drawings for it. Every change answers with
 * the whole list as it is now. Refused people get nothing.
 */
async function allowed() {
  return canUseNameNecklaces((await requireSessionOrRedirect()).roles);
}

const ids = (value: unknown) => (Array.isArray(value) ? value : [value]).filter((id): id is string => typeof id === "string").slice(0, MAX_NECKLACE_LIST * 2);
const knownDesign = (design: number | null | undefined) => (NECKLACE_DESIGN_NAMES.some((d) => d.number === design) ? design! : null);
const roomLeft = async () => MAX_NECKLACE_LIST - (await db.necklaceName.count({ where: { printedAt: null } }));

type Answer = { lists: NecklaceLists };

export async function loadNecklaces(): Promise<Answer | null> {
  if (!(await allowed())) return null;
  return { lists: await necklaceLists() };
}

/** Adds the names a design can write. `left` are the ones that could not be; `full` means there is no room and nothing was added. */
export async function addNecklaces(names: string[]): Promise<(Answer & { added: number; left: string[]; full: boolean }) | null> {
  if (!(await allowed()) || !Array.isArray(names)) return null;
  const asked = names.slice(0, MAX_NECKLACE_LIST + 1).map(String);
  const fits = (name: string) => canDrawName(cleanNecklaceName(name)) && Array.from(name).length <= MAX_NECKLACE_NAME;
  const good = asked.filter(fits);
  const full = good.length > (await roomLeft());
  if (!full && good.length > 0) {
    const businessId = await requireCurrentBusinessId();
    const now = Date.now();
    await db.necklaceName.createMany({ data: good.map((name, i) => ({ businessId, name: cleanNecklaceName(name), listedAt: new Date(now + i) })) });
  }
  return { lists: await necklaceLists(), added: full ? 0 : good.length, left: full ? asked : asked.filter((n) => !fits(n)), full };
}

/** Changes to one or many customers still on the list. One that a colleague removed or printed meanwhile is left alone. */
export async function saveNecklaces(changes: { id: string; edit: NecklaceEdit }[]): Promise<Answer | null> {
  if (!(await allowed()) || !Array.isArray(changes)) return null;
  const updates = changes.slice(0, MAX_NECKLACE_LIST * 2).flatMap((change) => {
    const { design, widthMm, ...rest } = readNecklaceEdit(change?.edit);
    const data = { ...rest, ...(design === undefined ? {} : { design: knownDesign(design) }), ...(widthMm === undefined ? {} : { widthMm: Number(widthMm) }) };
    return typeof change?.id === "string" && Object.keys(data).length > 0 ? [db.necklaceName.updateMany({ where: { id: change.id, printedAt: null }, data })] : [];
  });
  await Promise.all(updates);
  return { lists: await necklaceLists() };
}

export async function markNecklacesPrinted(printed: string[]): Promise<Answer | null> {
  if (!(await allowed())) return null;
  await db.necklaceName.updateMany({ where: { id: { in: ids(printed) }, printedAt: null }, data: { printedAt: new Date() } });
  return { lists: await necklaceLists() };
}

/** Back on the list, at the end. */
export async function putNecklaceBack(id: string): Promise<(Answer & { full: boolean }) | null> {
  if (!(await allowed())) return null;
  const full = (await roomLeft()) < 1;
  if (!full) await db.necklaceName.updateMany({ where: { id: { in: ids(id) }, printedAt: { not: null } }, data: { printedAt: null, listedAt: new Date() } });
  return { lists: await necklaceLists(), full };
}

export async function removeNecklace(id: string): Promise<Answer | null> {
  if (!(await allowed())) return null;
  await db.necklaceName.deleteMany({ where: { id: { in: ids(id) }, printedAt: null } });
  return { lists: await necklaceLists() };
}

/**
 * The list used to be kept in each browser. The first time such a browser
 * opens the page, its names join the shared list. Sending them twice adds
 * them once. `taken` are the ones now in the database: the browser forgets
 * only those.
 */
export async function bringNecklaces(kept: { rows: unknown; printed: unknown }): Promise<(Answer & { taken: string[] }) | null> {
  if (!(await allowed())) return null;
  const businessId = await requireCurrentBusinessId();
  const now = Date.now();
  const toData = (r: ReturnType<typeof readNecklaceRows>[number], i: number) => ({ ...r, businessId, design: knownDesign(r.design), widthMm: Number(r.widthMm), listedAt: new Date(now + i) });
  const rows = readNecklaceRows(kept?.rows);
  const printed = readNecklaceRows(kept?.printed);
  const known = async () => (await db.necklaceName.findMany({ where: { id: { in: [...rows, ...printed].map((r) => r.id) } }, select: { id: true } })).map((r) => r.id);
  const before = new Set(await known());
  const fitting = rows.filter((r) => !before.has(r.id)).slice(0, Math.max(await roomLeft(), 0));
  await db.necklaceName.createMany({
    data: [...fitting.map(toData), ...printed.map((r, i) => ({ ...toData(r, i), printedAt: new Date(now - i) }))],
    skipDuplicates: true,
  });
  return { lists: await necklaceLists(), taken: await known() };
}

/** The chosen design of several names at once, in the order asked. */
export async function drawChosen(wanted: { name: string; design: number }[]): Promise<(NecklaceDesign | null)[]> {
  if (!(await allowed()) || !Array.isArray(wanted)) return [];
  return wanted.slice(0, MAX_NECKLACE_LIST).map((w) => drawNecklaceDesign(cleanNecklaceName(String(w?.name)), Number(w?.design)));
}

/** Every design that can write this name, for the picture the client chooses from. */
export async function drawForClient(name: string): Promise<NecklaceDesign[]> {
  if (!(await allowed())) return [];
  return drawNecklaceDesigns(cleanNecklaceName(String(name))).filter((d) => d.path);
}
