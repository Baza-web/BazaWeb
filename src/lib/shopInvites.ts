import "server-only";
import crypto from "node:crypto";
import { hashPassword, toLinkedAccount, type LinkedAccount } from "./auth";
import { brandShopName, isShown } from "./brandShops";
import { unscopedDb } from "./db";
import { gemLogUrl, marketUrl } from "./externalApp";
import { platformSuperadminEmails } from "./platformAdmin";
import { roomForStaff } from "./planLimits";
import { assertStrongOwnerPassword } from "./provisioning";
import { tellAcross } from "./tellOwner";

/**
 * A login for one shop on the marketplace, without anybody writing a password
 * for somebody else: the business sends a link, and whoever opens it writes
 * their name and e-mail address and chooses their own password. The link works
 * once, and for INVITE_DAYS.
 *
 * Such a person is a member of staff with the role SHOPKEEPER and one shop
 * (Staff.shopBrandId). They stay inside the business, so its stock, orders and
 * books stay one; src/lib/auth.ts keeps everything but their shop closed.
 */
export const INVITE_DAYS = 14;

/** The end of the link. Worked out from the server's secret, so the database never holds a link that works. */
function mark(id: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET environment variable is not set");
  return crypto.createHmac("sha256", secret).update(`shop-first-login:${id}`).digest("hex").slice(0, 40);
}

function idFrom(token: string): string | null {
  const [, id, given] = token.match(/^([a-z0-9]{10,40})-([0-9a-f]{40})$/) ?? [];
  return id && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(mark(id))) ? id : null;
}

/** At the marketplace's own address if there is one: that is where a shop is run. */
export function inviteLink(id: string): string {
  const base = marketUrl() ?? gemLogUrl() ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return new URL(`/first-login/${id}-${mark(id)}`, base).toString();
}

const OPEN = (now: Date) => ({ usedAt: null, expiresAt: { gt: now } });

export type ShopLogin = {
  brandId: string;
  name: string;
  /** Who runs it now. */
  keepers: { id: string; name: string; email: string }[];
  /** A link that still works. */
  invite: { id: string; link: string; expiresAt: Date } | null;
};

/** Every open brand shop of the business, and how somebody gets into it. */
export async function shopLogins(businessId: string, only?: string): Promise<ShopLogin[]> {
  const brands = await unscopedDb.brand.findMany({
    where: { businessId, ...(only ? { id: only } : {}), marketOn: true, active: true, marketSlug: { not: null } },
    select: {
      id: true, name: true, marketName: true,
      shopkeepers: { where: { role: "SHOPKEEPER", active: true, deletedAt: null }, select: { id: true, name: true, email: true }, orderBy: { createdAt: "asc" } },
      shopInvites: { where: OPEN(new Date()), select: { id: true, expiresAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  return brands
    .map((b) => ({ brandId: b.id, name: brandShopName(b), keepers: b.shopkeepers, invite: b.shopInvites[0] ? { ...b.shopInvites[0], link: inviteLink(b.shopInvites[0].id) } : null }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** New links for these shops, one each. An unused one from before stops working. */
export async function makeInvites(businessId: string, brandIds: string[], staffId: string): Promise<number> {
  const brands = await unscopedDb.brand.findMany({ where: { businessId, id: { in: brandIds }, marketOn: true, active: true, marketSlug: { not: null } }, select: { id: true } });
  const ids = brands.map((b) => b.id);
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 3600_000);
  await unscopedDb.$transaction([
    unscopedDb.shopInvite.deleteMany({ where: { businessId, brandId: { in: ids }, usedAt: null } }),
    unscopedDb.shopInvite.createMany({ data: ids.map((brandId) => ({ businessId, brandId, createdById: staffId, expiresAt })) }),
  ]);
  return ids.length;
}

export const cancelInvite = (businessId: string, brandId: string) => unscopedDb.shopInvite.deleteMany({ where: { businessId, brandId, usedAt: null } });

/** The person can't come in any more. What they did stays in the records under their name. */
export const takeLoginAway = async (businessId: string, staffId: string) =>
  (await unscopedDb.staff.updateMany({ where: { id: staffId, businessId, role: "SHOPKEEPER", active: true }, data: { active: false } })).count > 0;

const INVITE = { brand: { select: { id: true, name: true, active: true, marketOn: true, marketSlug: true, marketName: true, marketLogoUrl: true } }, business: { select: { id: true, name: true, active: true } } } as const;

/** What a link opens, or null: wrong, used, too old, or the shop is closed. */
export async function readInvite(token: string) {
  const id = idFrom(token);
  const invite = id && (await unscopedDb.shopInvite.findFirst({ where: { id, ...OPEN(new Date()) }, include: INVITE }));
  return invite && invite.business.active && isShown(invite.brand) ? { id: invite.id, shop: brandShopName(invite.brand), logoUrl: invite.brand.marketLogoUrl, brandId: invite.brand.id, businessId: invite.businessId, businessName: invite.business.name } : null;
}

class Taken extends Error {}

/** Makes the login, and uses the link up. */
export async function makeShopLogin(token: string, who: { name: string; email: string; password: string }): Promise<{ account: LinkedAccount } | { error: string; field?: string }> {
  const invite = await readInvite(token);
  if (!invite) return { error: "This link doesn't work any more. Ask for a new one." };
  try {
    assertStrongOwnerPassword(who.password);
  } catch (err) {
    return { error: (err as Error).message, field: "password" };
  }
  const { businessId, brandId } = invite;
  const had = await unscopedDb.staff.findUnique({ where: { businessId_email: { businessId, email: who.email } }, select: { id: true, role: true, active: true, shopBrandId: true, deletedAt: true } });
  // Somebody who ran a shop here before, or who has forgotten the password of this very shop.
  const again = had && had.role === "SHOPKEEPER" && !had.deletedAt && (!had.active || had.shopBrandId === brandId);
  // The platform owner's own address must never be somebody else's login (src/lib/platformAdmin.ts).
  if ((had && !again) || platformSuperadminEmails().includes(who.email)) return { error: `This e-mail address has a login at ${invite.businessName} already. Use another one for this shop.`, field: "email" };
  if (!had?.active && !(await roomForStaff(businessId))) return { error: `${invite.businessName} can't add another login at the moment. Please tell them.` };

  const passwordHash = await hashPassword(who.password);
  const fresh = { name: who.name, passwordHash, shopBrandId: brandId, active: true, failedLoginAttempts: 0, lockedUntil: null };
  try {
    const staff = await unscopedDb.$transaction(async (tx) => {
      // Of two people with the same link only one finds it unused.
      const { count } = await tx.shopInvite.updateMany({ where: { id: invite.id, ...OPEN(new Date()) }, data: { usedAt: new Date() } });
      if (count === 0) throw new Taken();
      const branch = await tx.branch.findFirst({ where: { businessId }, orderBy: { createdAt: "asc" }, select: { id: true } });
      const row = again
        ? await tx.staff.update({ where: { id: had.id }, data: fresh, include: { business: { select: { name: true } } } })
        : await tx.staff.create({ data: { ...fresh, email: who.email, role: "SHOPKEEPER", businessId, branchId: branch?.id }, include: { business: { select: { name: true } } } });
      await tx.staffActivityLog.create({ data: { businessId, staffId: row.id, action: "SHOP_LOGIN", entityType: "BRAND", entityId: brandId, entityLabel: invite.shop, summary: `Made their own login for the shop ${invite.shop}` } });
      return row;
    });
    const owners = await unscopedDb.staff.findMany({ where: { businessId, active: true, role: { in: ["OWNER", "ADMIN"] } }, select: { id: true } });
    await tellAcross(owners.map((o) => o.id), { title: `${invite.shop} has a login`, body: `${who.name} (${who.email}) opened the shop with your link. If that wasn't who you sent it to, take the login away.`, link: "/inventory/marketplace/logins" });
    return { account: toLinkedAccount(staff) };
  } catch (err) {
    if (err instanceof Taken) return { error: "This link has just been used. Ask for a new one." };
    if ((err as { code?: string }).code === "P2002") return { error: "This e-mail address has a login already. Use another one.", field: "email" };
    throw err;
  }
}
