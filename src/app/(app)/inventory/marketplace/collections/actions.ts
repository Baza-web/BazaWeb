"use server";

import { revalidatePath } from "next/cache";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canRunShop } from "@/lib/myShop";
import { canManageBrands } from "@/lib/rbac";
import { openCollection, type Opened } from "@/lib/shopifyConnect";

/** One collection; the page asks for them one after the other, so a slow store never keeps one request open for minutes. */
export async function openOne(store: string, collection: string, branchId: string, brandId: string | null): Promise<Opened> {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session) || !canManageBrands(session.roles)) throw new Error("Forbidden");
  return openCollection(session, { store: String(store), collection: String(collection), branchId: String(branchId), brandId: brandId ? String(brandId) : null });
}

export async function allOpened() {
  await requireSessionOrRedirect();
  revalidatePath("/inventory", "layout");
}
