"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { FieldFormResult } from "@/components/FieldForm";
import { requireSessionOrRedirect } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManageIntegrations } from "@/lib/rbac";
import { typedSellerDetails } from "@/lib/sellerDetails";
import { tellPlatformOwner } from "@/lib/tellOwner";

/** The Owner only: it says who answers for the shop. */
export async function saveSellerDetails(formData: FormData): Promise<FieldFormResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const details = typedSellerDetails(formData);
  if ("error" in details) return details;
  const had = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { name: true, practiceFilledAt: true, marketStatus: true, marketChecks: true, sellerKind: true, sellerLegalName: true, sellerRegNumber: true, sellerAddress: true, sellerCountry: true, sellerDetailsAt: true } });
  if (had.practiceFilledAt) return { error: "This is a practice account. It is never shown to buyers, so there is nothing to send." };
  const changed = (Object.keys(details) as (keyof typeof details)[]).some((k) => had[k] !== details[k]);
  if (!changed) return { error: "Nothing has changed." };
  // Our team saw the papers of the name that stood there before.
  const other = had.sellerLegalName !== null && (had.sellerLegalName !== details.sellerLegalName || had.sellerRegNumber !== details.sellerRegNumber || had.sellerKind !== details.sellerKind);
  await db.business.update({
    where: { id: session.businessId },
    data: { ...details, sellerDetailsAt: new Date(), ...(other ? { marketChecks: had.marketChecks.filter((c) => c !== "IDENTITY") } : {}) },
  });
  after(() => tellPlatformOwner({ title: had.sellerDetailsAt ? "A shop changed its business details" : "Business details to check", body: `${had.name} ${had.marketStatus === "WAITING" ? "is waiting for your yes." : "is on the marketplace already."}`, link: "/platform-admin/shops" }));
  revalidatePath("/my-shop");
  revalidatePath("/inventory/marketplace");
}
