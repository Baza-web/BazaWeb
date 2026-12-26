import "server-only";
import { PrismaClient, type Plan } from "@prisma/client";
import { hashPassword } from "./auth";
import type { CurrencyCode } from "./currency";
import type { ToolKey } from "./tools";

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
 * The actual creation logic, shared by both public entry points below.
 * Takes an already-hashed password so the Stripe-driven path (which must
 * hash the password BEFORE redirecting to Checkout — see
 * provisionBusinessFromCheckout's own comment for why) and the plaintext
 * path (provisionBusiness) can both funnel through one place.
 */
async function createBusinessRecord(params: {
  /** Not on the marketplace until the platform owner has approved it. */
  askFirst?: boolean;
  businessName: string;
  ownerEmail: string;
  passwordHash: string;
  ownerName?: string;
  branchName?: string;
  plan?: Plan;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  subdomainEnabled?: boolean;
  /** A gem trader: starts with the short menu (src/lib/simpleMenu.ts). */
  simpleMenu?: boolean;
  /** Only these tools instead of the whole system (src/lib/tools.ts). */
  tools?: ToolKey[];
  /** Currency of the accounts; left out = the platform's default. The owner can change it in Settings until the first record. */
  currency?: CurrencyCode;
  /** A practice account (src/lib/practice.ts). The only place that ever makes a business one. */
  practice?: boolean;
  /** A shop somebody opened by themselves on the marketplace (src/app/open-shop): buyers see it only after the platform owner approves it. */
  freeShop?: { slug: string; whatsappContactNumber: string; gemLicence: string };
}) {
  const businessName = params.businessName.trim();
  const ownerEmail = params.ownerEmail.trim().toLowerCase();
  const ownerName = params.ownerName?.trim() || "Owner";
  const branchName = params.branchName?.trim() || "Main Branch";

  const slug = params.freeShop?.slug ?? slugify(businessName);
  const existingBusiness = await rawDb.business.findUnique({ where: { slug } });
  // A brand's shop on the marketplace answers at the same kind of address (src/lib/brandShops.ts).
  if (existingBusiness || (await rawDb.brand.findUnique({ where: { marketSlug: slug }, select: { id: true } }))) {
    throw new BusinessSlugTakenError(`A business named "${businessName}" (slug "${slug}") already exists.`);
  }

  const business = await rawDb.business.create({
    data: {
      name: businessName,
      slug,
      ...(params.currency ? { currency: params.currency } : {}),
      subdomainEnabled: params.subdomainEnabled ?? false,
      simpleMenu: params.simpleMenu ?? false,
      tools: params.tools ?? [],
      ...(params.freeShop
        ? { marketStatus: "WAITING" as const, storefrontEnabled: true, whatsappContactNumber: params.freeShop.whatsappContactNumber, gemLicence: params.freeShop.gemLicence }
        : params.askFirst
          ? { marketStatus: "WAITING" as const }
          : {}),
      // On the platform owner's list of clients from the first day. A practice account is nobody's, and
      // free shops have their own list (Platform Admin → Shops) until they take something more.
      ...(params.freeShop ? {} : params.practice ? { practiceFilledAt: new Date() } : { platformClient: { create: { name: businessName, contactName: ownerName, email: ownerEmail } } }),
      ...(params.plan ? { plan: params.plan } : {}),
      ...(params.stripeCustomerId ? { stripeCustomerId: params.stripeCustomerId } : {}),
      ...(params.stripeSubscriptionId ? { stripeSubscriptionId: params.stripeSubscriptionId } : {}),
    },
  });
  const branch = await rawDb.branch.create({ data: { name: branchName, businessId: business.id } });
  const owner = await rawDb.staff.create({
    data: {
      name: ownerName,
      email: ownerEmail,
      passwordHash: params.passwordHash,
      role: "OWNER",
      branchId: branch.id,
      businessId: business.id,
    },
  });

  return { business, branch, owner };
}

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
  subdomainEnabled?: boolean;
  simpleMenu?: boolean;
  tools?: ToolKey[];
  plan?: Plan;
  currency?: CurrencyCode;
  practice?: boolean;
  freeShop?: { slug: string; whatsappContactNumber: string; gemLicence: string };
}) {
  assertStrongOwnerPassword(params.ownerPassword);
  const passwordHash = await hashPassword(params.ownerPassword);
  return createBusinessRecord({ ...params, passwordHash });
}

/**
 * Provisions a business from a completed Stripe Checkout session (see
 * src/app/api/stripe/webhook/route.ts). Takes a password HASH, not a
 * plaintext password: the signup form hashes it immediately, before ever
 * redirecting the browser to Stripe's hosted Checkout page, so a plaintext
 * password is never placed in Checkout session metadata (which Stripe
 * dashboard users — not just us — can see) or transmitted anywhere after
 * the user leaves our own server. The hash is exactly as safe to carry
 * through metadata as it already is sitting in our own Staff table.
 */
export async function provisionBusinessFromCheckout(params: {
  businessName: string;
  ownerEmail: string;
  passwordHash: string;
  ownerName?: string;
  plan: Plan;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  simpleMenu?: boolean;
  currency?: CurrencyCode;
}) {
  // Whoever signs up by themselves sells to the public after our yes, like a free shop (src/lib/sellerDetails.ts).
  return createBusinessRecord({ ...params, askFirst: true });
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
      // A client who still uses another system, or has a price written down, stays on the list.
      await tx.platformClient.deleteMany({ where: { businessId, access: { none: {} }, fees: { none: {} } } });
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
