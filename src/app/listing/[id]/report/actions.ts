"use server";

import { z } from "zod";
import type { FieldFormResult } from "@/components/FieldForm";
import { reportPiece } from "@/lib/marketTrust";
import { REPORT_LENGTH, reportReason } from "@/lib/marketTrustRules";
import { isMarketplaceHost, publicItem } from "@/lib/storefront";
import { tooMany, visitor } from "@/lib/visitorLimit";

const WAIT = "That's a lot in a short time. Please wait a while and try again.";

/** Open to anybody: no account, one piece at a time, and never answered with anything about the shop. */
export async function sendReport(itemId: string, formData: FormData): Promise<FieldFormResult> {
  if (!(await isMarketplaceHost())) return { error: "Pieces are reported on the marketplace." };
  // A box people never see; only programs fill it in.
  if (formData.get("website")) return { error: WAIT };
  const reason = reportReason(formData.get("reason"));
  if (!reason) return { error: "Choose what is wrong.", field: "reason" };
  const body = String(formData.get("body") ?? "").trim();
  if (body.length > REPORT_LENGTH) return { error: "Please make it shorter.", field: "body" };
  if (reason.key === "OTHER" && body.length < 5) return { error: "Tell us in a few words what is wrong.", field: "body" };
  const typed = String(formData.get("email") ?? "").trim().toLowerCase();
  const email = typed ? z.string().email().max(200).safeParse(typed) : null;
  if (email && !email.success) return { error: "Check your email address, or leave it empty.", field: "email" };
  const item = await publicItem({ id: itemId });
  if (!item) return { error: "This piece isn't on the marketplace any more." };
  if (tooMany(`report:${await visitor()}`, 6) || tooMany("report", 120)) return { error: WAIT };
  await reportPiece(item, { reason: reason.key, body: body || null, email: email?.data ?? null });
  return { go: `/listing/${item.id}/report?sent=1` };
}
