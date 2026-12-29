"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logActivity } from "@/lib/activityLog";
import { requireSessionOrRedirect, type ActiveSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canRunShop } from "@/lib/myShop";
import { canManageBrands } from "@/lib/rbac";
import { cancelInvite, makeInvites, shopLogins, takeLoginAway } from "@/lib/shopInvites";

const PAGE = "/inventory/marketplace/logins";

async function loginsSession(): Promise<ActiveSession> {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session) || !canManageBrands(session.roles)) throw new Error("Forbidden");
  return session;
}

const note = (session: ActiveSession, summary: string) => logActivity(session, { action: "SHOP_LOGIN", entityType: "BRAND", entityLabel: "Shop logins", summary });
const done = (message: string): never => {
  revalidatePath(PAGE);
  redirect(`${PAGE}?message=${encodeURIComponent(message)}`);
};

/** One link for each shop nobody runs yet. Links that still work stay as they are: they may have been sent already. */
export async function linksForAll() {
  const session = await loginsSession();
  const without = (await shopLogins(session.businessId)).filter((s) => s.keepers.length === 0 && !s.invite);
  const made = await makeInvites(session.businessId, without.map((s) => s.brandId), session.staffId);
  if (made > 0) await note(session, `Made first-login links for ${made} ${made === 1 ? "shop" : "shops"}`);
  done(made > 0 ? `${made} ${made === 1 ? "link is" : "links are"} ready. Send each one to the person who runs that shop.` : "Every shop has a login or a link already.");
}

export async function newLink(brandId: string) {
  const session = await loginsSession();
  const brand = await db.brand.findFirst({ where: { id: String(brandId) }, select: { id: true, name: true } });
  if (!brand || (await makeInvites(session.businessId, [brand.id], session.staffId)) === 0) redirect(PAGE);
  await note(session, `Made a first-login link for ${brand.name}`);
  done(`The link for ${brand.name} is ready.`);
}

export async function dropLink(brandId: string) {
  const session = await loginsSession();
  const { count } = await cancelInvite(session.businessId, String(brandId));
  if (count > 0) await note(session, "Cancelled a first-login link");
  done("That link doesn't work any more.");
}

export async function endLogin(staffId: string) {
  const session = await loginsSession();
  const who = await db.staff.findFirst({ where: { id: String(staffId), role: "SHOPKEEPER" }, select: { id: true, name: true } });
  if (!who || !(await takeLoginAway(session.businessId, who.id))) redirect(PAGE);
  await note(session, `Took away the shop login of ${who.name}`);
  done(`${who.name} can't sign in any more. The shop and its pieces stay as they are.`);
}
