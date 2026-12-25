import "server-only";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { MarketBuyer } from "@prisma/client";
import { unscopedDb } from "./db";
import { isMarketplaceHost } from "./storefront";

/**
 * People who buy on the marketplace. Their sign-in is a thing of its own: its
 * own cookie, its own kind of token (the audience below), its own table. It
 * opens their own orders and nothing in any business, and a staff sign-in
 * never counts as one.
 */
const COOKIE = "gemlog_buyer";
const DAYS = 60;
const SIGNED_IN = "market-buyer";
const NEW_PASSWORD = "market-buyer-new-password";

function key() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET environment variable is not set");
  return new TextEncoder().encode(secret);
}

const token = (buyerId: string, audience: string, until: string, more: Record<string, string> = {}) =>
  new SignJWT({ buyerId, ...more }).setProtectedHeader({ alg: "HS256" }).setAudience(audience).setIssuedAt().setExpirationTime(until).sign(key());

async function read(given: string | undefined, audience: string) {
  if (!given) return null;
  try {
    const { payload } = await jwtVerify(given, key(), { audience });
    return typeof payload.buyerId === "string" ? (payload as { buyerId: string; iat: number; mark?: string }) : null;
  } catch {
    return null;
  }
}

/** The buyer who is signed in, on the marketplace's own address. Null for everybody else. */
export const getBuyer = cache(async (): Promise<MarketBuyer | null> => {
  if (!(await isMarketplaceHost())) return null;
  const said = await read((await cookies()).get(COOKIE)?.value, SIGNED_IN);
  if (!said) return null;
  const buyer = await unscopedDb.marketBuyer.findUnique({ where: { id: said.buyerId } });
  // A new password signs out every device from before (tokens count in whole seconds).
  return buyer && said.iat >= Math.floor(buyer.passwordChangedAt.getTime() / 1000) ? buyer : null;
});

/** For pages: signs in first, then comes back here. */
export async function requireBuyer(backTo: string): Promise<MarketBuyer> {
  return (await getBuyer()) ?? redirect(`/my-orders/sign-in?next=${encodeURIComponent(backTo)}`);
}

export async function signInBuyer(buyerId: string) {
  (await cookies()).set(COOKIE, await token(buyerId, SIGNED_IN, `${DAYS}d`), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DAYS * 24 * 60 * 60,
  });
}

export const signOutBuyer = async () => (await cookies()).delete(COOKIE);

export const hashBuyerPassword = (password: string) => bcrypt.hash(password, 12);
const NOBODY = "$2a$12$CwTycUXWue0Thq9StjUM0uJ8.kWl9PyhFHfRiJ9T9FnkXQxC1uKyG"; // so a wrong email takes as long as a wrong password

export async function buyerWithPassword(email: string, password: string): Promise<MarketBuyer | null> {
  const buyer = await unscopedDb.marketBuyer.findUnique({ where: { email } });
  const right = await bcrypt.compare(password, buyer?.passwordHash ?? NOBODY);
  return right ? buyer : null;
}

/** Changes with the password, so a link works once and older links stop too. */
const mark = (passwordHash: string) => crypto.createHash("sha256").update(passwordHash).digest("base64url").slice(0, 22);

export const newPasswordKey = (buyer: MarketBuyer) => token(buyer.id, NEW_PASSWORD, "1h", { mark: mark(buyer.passwordHash) });

export async function buyerForNewPassword(given: string): Promise<MarketBuyer | null> {
  const said = await read(given, NEW_PASSWORD);
  const buyer = said && (await unscopedDb.marketBuyer.findUnique({ where: { id: said.buyerId } }));
  return buyer && said.mark === mark(buyer.passwordHash) ? buyer : null;
}

/** Only pages of the buying part, never another website: what `next` may be. */
export const safeNext = (next: unknown) => (typeof next === "string" && /^\/(buy|my-orders|listing)(\/[\w-]+)?(\?offer=1)?$/.test(next) ? next : "/my-orders");
