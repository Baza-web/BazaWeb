import "server-only";
import { unscopedDb } from "./db";
import { tellAcross } from "./tellOwner";
import { FREE_SHOP_PIECES, onlyFreeShop } from "./tools";

/** A free shop that takes something more becomes a client: it goes on the list where prices are written down. */
export async function addToClients(businessId: string) {
  const b = await unscopedDb.business.findUnique({
    where: { id: businessId },
    select: { name: true, whatsappContactNumber: true, platformClient: { select: { id: true } }, staffs: { where: { role: "OWNER" }, orderBy: { createdAt: "asc" }, take: 1, select: { name: true, email: true } } },
  });
  if (!b || b.platformClient) return;
  await unscopedDb.platformClient.create({ data: { businessId, name: b.name, contactName: b.staffs[0]?.name, email: b.staffs[0]?.email, phone: b.whatsappContactNumber ? `+${b.whatsappContactNumber}` : null } });
}

export async function tellOwners(businessId: string, title: string, body: string, link: string) {
  const owners = await unscopedDb.staff.findMany({ where: { businessId, role: "OWNER", active: true }, select: { id: true } });
  await tellAcross(owners.map((o) => o.id), { title, body, link });
}

const EVERY = 10 * 60 * 1000;
let last = 0;

/**
 * Tidies up after free days that are over: a free shop shows 20 pieces, so the
 * newer ones over that are hidden (never deleted), and its owner is told. The
 * system itself closed on time already (accessNow). Runs when the shop's own
 * people open a page, when the platform owner opens Shops, and now and then
 * when buyers look, so no timer has to be set up on the server.
 */
export async function endTrials(businessId?: string) {
  if (!businessId) {
    if (Date.now() - last < EVERY) return;
    last = Date.now();
  }
  try {
    const over = { trialEndsAt: { lte: new Date() }, trialClosedAt: null };
    for (const { id, tools } of await unscopedDb.business.findMany({ where: { ...over, ...(businessId ? { id: businessId } : {}) }, select: { id: true, tools: true } })) {
      const hidden = await unscopedDb.$transaction(async (tx) => {
        const { count } = await tx.business.updateMany({ where: { id, ...over }, data: { trialClosedAt: new Date() } });
        if (count === 0 || !onlyFreeShop(tools)) return null; // somebody else did it, or it has a plan now
        const extra = await tx.inventoryItem.findMany({ where: { businessId: id, visibility: "PUBLIC", status: "IN_STOCK" }, orderBy: { createdAt: "asc" }, skip: FREE_SHOP_PIECES, select: { id: true } });
        await tx.inventoryItem.updateMany({ where: { id: { in: extra.map((i) => i.id) } }, data: { visibility: "SHOP" } });
        return extra.length;
      });
      if (hidden === null) continue;
      const more = hidden > 0 ? ` A free shop shows ${FREE_SHOP_PIECES} pieces, so ${hidden === 1 ? "one is" : `${hidden} are`} hidden now.` : "";
      await tellOwners(id, "Your free days are over", `Everything you wrote is kept, and your shop stays open.${more}`, "/settings/plan");
    }
  } catch (err) {
    console.error("Free days could not be tidied up", err);
  }
}
