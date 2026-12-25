import "server-only";
import { unscopedDb } from "./db";
import { platformSuperadminStaffIds } from "./platformAdmin";
import { sendWebPush } from "./push";

type Message = { title: string; body: string; link: string };

/**
 * The bell and the phone of people in another business than the one signed in
 * (notifyStaff only finds the caller's own). For the platform only: the ids
 * come from our own lookup, never from a request. Never throws: what the
 * message is about is saved whether or not this works.
 */
export async function tellAcross(staffIds: string[], { title, body, link }: Message) {
  try {
    for (const staffId of staffIds) {
      const staff = await unscopedDb.staff.findUnique({ where: { id: staffId }, select: { businessId: true, pushSubscriptions: true } });
      if (!staff) continue;
      await unscopedDb.notification.create({ data: { staffId, businessId: staff.businessId, type: "SYSTEM", title, body, link } });
      await Promise.all(staff.pushSubscriptions.map((sub) => sendWebPush(sub, { title, body, link })));
    }
  } catch (err) {
    console.error(`Could not be told: ${title}`, err);
  }
}

/** The platform owner, whoever is signed in: a shop, a client or nobody. */
export async function tellPlatformOwner(message: Message) {
  await tellAcross(await platformSuperadminStaffIds().catch(() => []), message);
}
