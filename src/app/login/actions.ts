"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { after } from "next/server";
import { db } from "@/lib/db";
import {
  createSessionCookie,
  continueSignIn,
  getPendingLogin,
  getAccountsWaitingForCode,
  clearPendingLoginCookie,
  homePath,
  letIn,
  verifyPassword,
  switchedOffMessage,
  toLinkedAccount,
} from "@/lib/auth";
import { platformSuperadminStaffIds } from "@/lib/platformAdmin";
import { warnPlatformOwner } from "@/lib/tellOwner";
import { WRONG_CODE, checkPhoneCode, tooManyCodes } from "@/lib/phoneCode";

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

// A single-instance, in-memory limiter against password-spray from one
// source across many accounts. Per-account lockout below is the durable
// defense; this resets on restart and doesn't span multiple app instances,
// which is fine for this self-hosted single-container deployment.
const MAX_ATTEMPTS_PER_IP = 20;
const IP_WINDOW_MS = 15 * 60 * 1000;
const attemptsByIp = new Map<string, number[]>();

function isIpRateLimited(ip: string) {
  const now = Date.now();
  const attempts = (attemptsByIp.get(ip) ?? []).filter((t) => now - t < IP_WINDOW_MS);
  attempts.push(now);
  attemptsByIp.set(ip, attempts);
  return attempts.length > MAX_ATTEMPTS_PER_IP;
}

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

export async function login(formData: FormData) {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    redirect("/login?error=" + encodeURIComponent("Enter a valid email and password."));
  }

  const ip = await clientIp();
  if (isIpRateLimited(ip)) {
    redirect("/login?error=" + encodeURIComponent("Too many login attempts from your network. Please wait a few minutes and try again."));
  }

  // Email is unique per business, not globally — the same person can have a
  // separate Staff row (own role, own password) in more than one business,
  // so a login looks up every row for this email and verifies the typed
  // password against each one it's allowed to try. The one exception: a
  // tenant subdomain (see src/middleware.ts + login/page.tsx) narrows this
  // to that one business, so a visitor there never sees the cross-business
  // chooser for an email that happens to also exist elsewhere. Re-resolving
  // the slug here (not just trusting the hidden field) costs one indexed
  // lookup and means a tampered value can only narrow the search, never
  // widen it — it still can't authenticate an account whose own password
  // check fails.
  const email = parsed.data.email.toLowerCase();
  const tenantSlug = String(formData.get("tenantSlug") ?? "").trim();
  const tenantBusiness = tenantSlug ? await db.business.findUnique({ where: { slug: tenantSlug } }) : null;
  const candidates = await db.staff.findMany({
    where: tenantBusiness ? { email, businessId: tenantBusiness.id } : { email },
    include: { business: true },
  });
  const activeCandidates = candidates.filter((c) => c.active);
  if (activeCandidates.length === 0) {
    redirect("/login?error=" + encodeURIComponent("No active account found with that email."));
  }

  const now = new Date();
  const unlockedCandidates = activeCandidates.filter((c) => !c.lockedUntil || c.lockedUntil <= now);
  if (unlockedCandidates.length === 0) {
    const minutesLeft = Math.max(
      ...activeCandidates.map((c) => Math.ceil((c.lockedUntil!.getTime() - now.getTime()) / 60000)),
    );
    redirect(
      "/login?error=" +
        encodeURIComponent(`Too many failed attempts. Try again in ${minutesLeft} minute${minutesLeft === 1 ? "" : "s"}.`),
    );
  }

  const checks = await Promise.all(
    unlockedCandidates.map(async (c) => ({ candidate: c, ok: await verifyPassword(parsed.data.password, c.passwordHash) })),
  );
  const verified = checks.filter((r) => r.ok).map((r) => r.candidate);

  if (verified.length === 0) {
    // Same password, wrong for every account this email has — count it as one
    // failed attempt per account, since we don't know which one was intended.
    await Promise.all(
      unlockedCandidates.map((c) => {
        const failedLoginAttempts = c.failedLoginAttempts + 1;
        const lockedUntil =
          failedLoginAttempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000) : null;
        return db.staff.update({
          where: { id: c.id },
          data: { failedLoginAttempts: lockedUntil ? 0 : failedLoginAttempts, lockedUntil },
        });
      }),
    );
    const locked = unlockedCandidates.filter((c) => c.failedLoginAttempts + 1 >= MAX_FAILED_ATTEMPTS).map((c) => c.id);
    if (locked.length > 0) {
      after(async () => {
        if (!(await platformSuperadminStaffIds()).some((id) => locked.includes(id))) return;
        await warnPlatformOwner({
          title: "Wrong passwords on your account",
          body: `Somebody typed ${MAX_FAILED_ATTEMPTS} wrong passwords for your account, from the network address ${ip}. It is locked for ${LOCKOUT_MINUTES} minutes. If that wasn't you, change your password and turn on the phone code.`,
          link: "/account",
        });
      });
    }
    redirect("/login?error=" + encodeURIComponent("Incorrect password."));
  }

  await Promise.all(
    verified
      .filter((c) => c.failedLoginAttempts > 0 || c.lockedUntil)
      .map((c) => db.staff.update({ where: { id: c.id }, data: { failedLoginAttempts: 0, lockedUntil: null } })),
  );

  const open = verified.filter((c) => c.business.active);
  if (open.length === 0) {
    redirect("/login?error=" + encodeURIComponent(switchedOffMessage(verified.map((c) => c.business.name))));
  }
  redirect(await continueSignIn(open.map(toLinkedAccount)));
}

/** The second step, for an account with a phone code. */
export async function enterCode(formData: FormData) {
  const accounts = await getAccountsWaitingForCode();
  if (!accounts) {
    redirect("/login?error=" + encodeURIComponent("That took too long. Please sign in again."));
  }
  const result = await checkPhoneCode(accounts.map((a) => a.staffId), String(formData.get("code") ?? ""));
  if (result.waitMinutes) {
    redirect("/login/code?error=" + encodeURIComponent(tooManyCodes(result.waitMinutes)));
  }
  if (Object.keys(result.passed).length === 0) {
    redirect("/login/code?error=" + encodeURIComponent(WRONG_CODE));
  }
  // An account whose own code this wasn't stays shut, even though its password was right.
  redirect(await letIn(accounts.filter((a) => result.passed[a.staffId] || !result.needed.includes(a.staffId)), result.passed));
}

/** Finalizes a /login/choose-business pick into the real session. */
export async function chooseBusinessAtLogin(staffId: string) {
  const pending = await getPendingLogin();
  if (!pending) {
    redirect("/login?error=" + encodeURIComponent("That choice expired — please sign in again."));
  }
  const { accounts, phoneCode } = pending;

  const chosen = accounts.find((a) => a.staffId === staffId);
  if (!chosen) {
    redirect("/login?error=" + encodeURIComponent("That wasn't one of the accounts we just verified — please sign in again."));
  }

  await clearPendingLoginCookie();
  await createSessionCookie({ ...chosen, linkedAccounts: accounts.length > 1 ? accounts : undefined, phoneCode });
  redirect(await homePath(chosen));
}
