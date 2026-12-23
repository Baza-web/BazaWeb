"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canReviewCustomerRequests } from "@/lib/rbac";
import { EditNoLongerPossibleError, reviewEditRequest, cancelEditRequest } from "@/lib/editRequests";

export async function decideEditRequest(requestId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  // Coarse gate: Owner or Admin may be reviewing something. reviewEditRequest itself
  // enforces the fine-grained rule (Admin: ADMIN_DIRECT_ENTITY_TYPES only).
  if (!canReviewCustomerRequests(session.roles)) throw new Error("Forbidden");

  const decision = String(formData.get("decision"));
  if (decision !== "APPROVED" && decision !== "REJECTED") throw new Error("Invalid decision.");

  let refusal: string | null = null;
  try {
    await reviewEditRequest(session, requestId, decision);
  } catch (error) {
    if (!(error instanceof EditNoLongerPossibleError)) throw error;
    refusal = error.message;
  }
  // Outside the try: redirect() works by throwing.
  if (refusal) redirect(`/edit-requests?error=${encodeURIComponent(refusal)}`);

  revalidatePath("/edit-requests");
  revalidatePath("/staff");
  revalidatePath("/inventory");
  revalidatePath("/customers");
  revalidatePath("/sales");
  revalidatePath("/brands");
}

/** The requester can withdraw their own still-pending request at any time, rather than being stuck waiting on an Owner. */
export async function withdrawEditRequest(requestId: string) {
  const session = await requireSessionOrRedirect();
  await cancelEditRequest(session, requestId);
  revalidatePath("/edit-requests");
}
