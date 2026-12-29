import "server-only";
import { unscopedDb } from "./db";
import { emailConfigured, sendEmail } from "./email";
import { gemLogUrl } from "./externalApp";
import { platformSuperadminStaffIds } from "./platformAdmin";
import { sendWebPush } from "./push";
import { escapeHtml } from "./utils";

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

/**
 * Something the platform owner should look at soon, such as somebody trying
 * passwords on their account: the same, and an e-mail to PLATFORM_ALERT_EMAIL,
 * so that it reaches them when that account itself is the trouble. Never throws.
 */
export async function warnPlatformOwner(message: Message) {
  await tellPlatformOwner(message);
  const to = process.env.PLATFORM_ALERT_EMAIL?.trim();
  if (!to || !emailConfigured()) return;
  const base = gemLogUrl() ?? process.env.NEXT_PUBLIC_APP_URL;
  const link = base ? `<p><a href="${escapeHtml(new URL(message.link, base).toString())}">Open it</a></p>` : "";
  await sendEmail({ to, subject: message.title, html: `<p>${escapeHtml(message.body)}</p>${link}` }).catch((err) => console.error(`Could not be e-mailed: ${message.title}`, err));
}
