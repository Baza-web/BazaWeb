import "server-only";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "./auth";

/**
 * A deliberately UNEXTENDED Prisma client, used only in this file. The
 * tenant-scoping extension on the shared `db` export (see ./db) auto-injects
 * the CALLING session's own businessId into every create/update/delete —
 * exactly wrong here, since provisioning (or permanently removing) a
 * business must touch Branch/Staff rows under THAT business's id regardless
 * of which business (if any) the platform operator doing it happens to be
 * logged into right now. Tried the scoped client first for provisioning and
 * it silently created the new Owner under the admin's own business instead
 * of the new one — this is the fix, and the same reasoning applies to
 * deletion below. Cached on globalThis the same way db.ts caches its own
 * client, so Next's dev-mode hot reloading doesn't open a fresh connection
 * pool on every edit.
 */
const globalForRawPrisma = globalThis as unknown as { rawPrismaForProvisioning?: PrismaClient };
const rawDb = globalForRawPrisma.rawPrismaForProvisioning ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") {
  globalForRawPrisma.rawPrismaForProvisioning = rawDb;
}

const KNOWN_DEFAULT_PASSWORDS = new Set([
  "changeme123!",
  "password",
  "password123",
  "owner123",
  "admin123",
  "123456",
]);

export function assertStrongOwnerPassword(password: string | null | undefined): asserts password is string {
  if (!password || password.length < 10) {
    throw new Error("Password is missing or too short (minimum 10 characters).");
  }
  if (KNOWN_DEFAULT_PASSWORDS.has(password.toLowerCase())) {
    throw new Error("That's a known default/example password — set a unique one.");
  }
}

export function slugify(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "business";
}

export class BusinessSlugTakenError extends Error {}

/**
 * Creates a brand-new, fully independent Business — its own branch and its
 * first Owner account. Shared by /api/provision-business (token-gated URL,
 * for scripting) and the "Create a business" form on /platform-admin (for
 * doing it by hand) so the actual creation logic only lives in one place.
 * Caller is responsible for its own authorization check before calling this.
 */
export async function provisionBusiness(params: {
  businessName: string;
  ownerEmail: string;
  ownerPassword: string;
  ownerName?: string;
  branchName?: string;
}) {
  const businessName = params.businessName.trim();
  const ownerEmail = params.ownerEmail.trim().toLowerCase();
  const ownerName = params.ownerName?.trim() || "Owner";
  const branchName = params.branchName?.trim() || "Main Branch";

  assertStrongOwnerPassword(params.ownerPassword);

  const slug = slugify(businessName);
  const existingBusiness = await rawDb.business.findUnique({ where: { slug } });
  if (existingBusiness) {
    throw new BusinessSlugTakenError(`A business named "${businessName}" (slug "${slug}") already exists.`);
  }

  const business = await rawDb.business.create({ data: { name: businessName, slug } });
  const branch = await rawDb.branch.create({ data: { name: branchName, businessId: business.id } });
  const passwordHash = await hashPassword(params.ownerPassword);
  const owner = await rawDb.staff.create({
    data: {
      name: ownerName,
      email: ownerEmail,
      passwordHash,
      role: "OWNER",
      branchId: branch.id,
      businessId: business.id,
    },
  });

  return { business, branch, owner };
}

export class BusinessHasDataError extends Error {}

/**
 * Permanently removes a business and its provisioning scaffolding (Staff,
 * Branch) — but only if it's otherwise empty. There are no onDelete:
 * Cascade relations anywhere in the schema (see schema.prisma — every
 * business-scoped model is a plain FK), so rather than hand-maintaining a
 * delete order across 70+ tables (and risking leaving orphaned rows if one
 * is missed), this leans on Postgres's own foreign-key protection: deleting
 * Staff/Branch rows first, then the Business row itself, inside one
 * transaction. If ANY other table still references this business (a sale,
 * an inventory item, a repair order, anything), the delete throws and the
 * whole transaction rolls back untouched — which is exactly the safety net
 * we want for a true tenant-wipe. That failure surfaces here as
 * BusinessHasDataError.
 */
export async function deleteBusinessPermanently(businessId: string) {
  try {
    await rawDb.$transaction(async (tx) => {
      await tx.staff.deleteMany({ where: { businessId } });
      await tx.branch.deleteMany({ where: { businessId } });
      await tx.business.delete({ where: { id: businessId } });
    });
  } catch (err) {
    throw new BusinessHasDataError(
      (err as Error).message.includes("Record to delete does not exist")
        ? "That business no longer exists."
        : "This business still has real data (sales, inventory, orders, staff activity, etc.) and can't be deleted this way.",
    );
  }
}
