"use server";

import { revalidatePath } from "next/cache";
import { unscopedDb } from "@/lib/db";
import { requirePlatformSuperadmin } from "@/lib/platformAdmin";
import { tellAcross } from "@/lib/tellOwner";

/** Lets buyers see a shop, or takes it away from them. Nothing in it changes; its owner gets a notice. */
export async function decideShop(businessId: string, decision: "APPROVED" | "HIDDEN", formData: FormData): Promise<{ error?: string }> {
  const session = await requirePlatformSuperadmin();
  if (decision !== "APPROVED" && decision !== "HIDDEN") return { error: "Choose yes or no." };
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (decision === "HIDDEN" && note.length < 5) return { error: "Write what is missing or wrong, so the shop can put it right." };

  const { count } = await unscopedDb.business.updateMany({
    where: { id: businessId, practiceFilledAt: null },
    data: { marketStatus: decision, marketNote: decision === "HIDDEN" ? note : null, marketDecidedAt: new Date(), marketDecidedByEmail: session.email },
  });
  if (count === 0) return { error: "That shop is no longer here." };

  const owners = await unscopedDb.staff.findMany({ where: { businessId, role: "OWNER", active: true }, select: { id: true } });
  const [title, body] = decision === "APPROVED" ? ["Your shop is approved", "Buyers can see it on the marketplace now."] : ["Buyers can't see your shop at the moment", note];
  await tellAcross(owners.map((o) => o.id), { title, body, link: "/my-shop" });
  revalidatePath("/platform-admin/shops");
  return {};
}
