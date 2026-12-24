"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformSuperadmin } from "@/lib/platformAdmin";
import { markSolved, ownerReplied, saveSupportGuide } from "@/lib/support";
import { MAX_GUIDE, MAX_MESSAGE, supportSystem } from "@/lib/supportRules";

export async function replyToCustomer(ticketId: string, formData: FormData): Promise<{ error?: string }> {
  await requirePlatformSuperadmin();
  const body = String(formData.get("message") ?? "").trim();
  if (!body) return { error: "Write your answer first." };
  if (body.length > MAX_MESSAGE) return { error: `Please keep it under ${MAX_MESSAGE} characters.` };
  await ownerReplied(ticketId, body);
  revalidatePath("/platform-admin/support", "layout");
  return {};
}

export async function closeTicket(ticketId: string) {
  await requirePlatformSuperadmin();
  await markSolved(ticketId);
  revalidatePath("/platform-admin/support", "layout");
  redirect("/platform-admin/support");
}

export async function teachAssistant(system: string, formData: FormData): Promise<{ error?: string }> {
  await requirePlatformSuperadmin();
  if (!supportSystem(system)) return { error: "That system isn't in the list." };
  const notes = String(formData.get("notes") ?? "").trim();
  if (notes.length > MAX_GUIDE) return { error: `Please keep it under ${MAX_GUIDE} characters.` };
  await saveSupportGuide(system, notes);
  revalidatePath("/platform-admin/support", "layout");
  return {};
}
