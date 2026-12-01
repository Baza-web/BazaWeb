import "server-only";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "./auth";

/**
 * A deliberately UNEXTENDED Prisma client, used only in this file. The
 * tenant-scoping extension on the shared `db` export (see ./db) auto-injects
 * the CALLING session's own businessId into every create — exactly wrong
 * here, since provisioning a new business must write Branch/Staff rows
 * under that new business's id regardless of which business (if any) the
 * person doing the provisioning happens to be logged into right now. Tried
 * the scoped client first and it silently created the new Owner under the
 * admin's own business instead of the new one — this is the fix. Cached on
 * globalThis the same way db.ts caches its own client, so Next's dev-mode
 * hot reloading doesn't open a fresh connection pool on every edit.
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
