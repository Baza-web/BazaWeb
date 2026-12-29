"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import QRCode from "qrcode";
import { logActivity } from "@/lib/activityLog";
import { createSessionCookie, requireSessionOrRedirect, hashPassword, verifyPassword, type SessionPayload } from "@/lib/auth";
import { WRONG_CODE, beginPhoneCode, checkPhoneCode, confirmPhoneCode, removePhoneCode, replaceRecoveryCodes, tooManyCodes } from "@/lib/phoneCode";
import { setupLink } from "@/lib/totp";

const schema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8),
    confirmPassword: z.string().min(1),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "New passwords don't match",
    path: ["confirmPassword"],
  });

export async function changePassword(formData: FormData) {
  const session = await requireSessionOrRedirect({ shopkeeper: true });

  const parsed = schema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    redirect("/account?error=" + encodeURIComponent(parsed.error.issues[0].message));
  }

  const staff = await db.staff.findUniqueOrThrow({ where: { id: session.staffId } });
  const valid = await verifyPassword(parsed.data.currentPassword, staff.passwordHash);
  if (!valid) {
    redirect("/account?error=" + encodeURIComponent("Current password is incorrect."));
  }

  const passwordHash = await hashPassword(parsed.data.newPassword);
  await db.staff.update({ where: { id: session.staffId }, data: { passwordHash } });

  redirect("/account?success=1");
}

const linkedIds = (session: SessionPayload) => (session.linkedAccounts ?? []).map((a) => a.staffId).filter((id) => id !== session.staffId);
const noteInLog = (session: SessionPayload, summary: string) => logActivity(session, { action: "PHONE_CODE", entityType: "Staff", entityId: session.staffId, entityLabel: session.name, summary });

async function passwordIsRight(session: SessionPayload, data: FormData) {
  const staff = await db.staff.findUniqueOrThrow({ where: { id: session.staffId } });
  return verifyPassword(String(data.get("password") ?? ""), staff.passwordHash);
}

export async function startPhoneCode(data: FormData): Promise<{ error?: string; setup?: { secret: string; link: string; qr: string } }> {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  if (!(await passwordIsRight(session, data))) return { error: "That password isn't right." };
  const secret = await beginPhoneCode(session.staffId, linkedIds(session));
  if (!secret) return { error: "Your phone code is already on. Open this page again to see it." };
  const link = setupLink(secret, session.email, "GemLog OS");
  return { setup: { secret, link, qr: await QRCode.toDataURL(link, { margin: 2, width: 440 }) } };
}

export async function finishPhoneCode(data: FormData): Promise<{ error?: string; recovery?: string[] }> {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  const result = await confirmPhoneCode(session.staffId, linkedIds(session), String(data.get("code") ?? ""));
  if (!result) return { error: "That code isn't right. Type the 6 numbers your phone shows now." };
  // Every other session of this person ends here; this one has just shown a code.
  await createSessionCookie({ ...session, phoneCode: { ...session.phoneCode, ...result.proof } });
  await noteInLog(session, "Switched on their phone code");
  return { recovery: result.recovery };
}

async function codeIsRight(session: SessionPayload, data: FormData): Promise<{ error?: string }> {
  const check = await checkPhoneCode([session.staffId], String(data.get("code") ?? ""));
  if (check.passed[session.staffId]) return {};
  return { error: check.waitMinutes ? tooManyCodes(check.waitMinutes) : WRONG_CODE };
}

export async function newRecovery(data: FormData): Promise<{ error?: string; recovery?: string[] }> {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  const { error } = await codeIsRight(session, data);
  if (error) return { error };
  await noteInLog(session, "Made new recovery codes");
  return { recovery: await replaceRecoveryCodes([session.staffId, ...linkedIds(session)]) };
}

export async function stopPhoneCode(data: FormData): Promise<{ error?: string }> {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  if (!(await passwordIsRight(session, data))) return { error: "That password isn't right." };
  const { error } = await codeIsRight(session, data);
  if (error) return { error };
  await removePhoneCode([session.staffId, ...linkedIds(session)]);
  await noteInLog(session, "Switched off their phone code");
  revalidatePath("/account");
  return {};
}
