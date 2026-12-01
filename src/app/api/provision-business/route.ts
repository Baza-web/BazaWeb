import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { assertStrongOwnerPassword, slugify } from "@/lib/provisioning";

/**
 * Creates a brand-new, fully independent Business — its own branch and its
 * first Owner account — on demand. Unlike /api/setup (which only ever
 * bootstraps the very first install and refuses to run again), this is
 * meant to be called repeatedly: once per additional company the owner
 * wants to run under this same deployment. See DEPLOY.md.
 *
 * The new Owner's email can be the same email used in another business —
 * Staff.email is unique per business, not globally (see login/actions.ts) —
 * so the same person can sign into either one and switch between them.
 */
export async function GET(request: Request) {
  const provisionToken = process.env.PROVISION_TOKEN;
  if (!provisionToken) {
    return NextResponse.json({ error: "PROVISION_TOKEN is not configured." }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  if (searchParams.get("token") !== provisionToken) {
    return NextResponse.json({ error: "Invalid or missing token." }, { status: 403 });
  }

  const businessName = searchParams.get("businessName")?.trim();
  const ownerEmail = searchParams.get("ownerEmail")?.trim().toLowerCase();
  const ownerPassword = searchParams.get("ownerPassword");
  const ownerName = searchParams.get("ownerName")?.trim() || "Owner";
  const branchName = searchParams.get("branchName")?.trim() || "Main Branch";

  if (!businessName || !ownerEmail) {
    return NextResponse.json({ error: "businessName and ownerEmail are required query parameters." }, { status: 400 });
  }

  try {
    assertStrongOwnerPassword(ownerPassword);
  } catch (err) {
    return NextResponse.json({ error: `ownerPassword: ${(err as Error).message}` }, { status: 400 });
  }

  const slug = slugify(businessName);
  const existingBusiness = await db.business.findUnique({ where: { slug } });
  if (existingBusiness) {
    return NextResponse.json(
      { error: `A business named "${businessName}" (slug "${slug}") already exists.` },
      { status: 409 },
    );
  }

  const business = await db.business.create({ data: { name: businessName, slug } });
  const branch = await db.branch.create({ data: { name: branchName, businessId: business.id } });
  const passwordHash = await hashPassword(ownerPassword);
  const owner = await db.staff.create({
    data: {
      name: ownerName,
      email: ownerEmail,
      passwordHash,
      role: "OWNER",
      branchId: branch.id,
      businessId: business.id,
    },
  });

  return NextResponse.json({
    message: `Business "${business.name}" created. Sign in with the owner email/password below; change the password after first login.`,
    businessId: business.id,
    businessName: business.name,
    branch: branch.name,
    ownerEmail: owner.email,
  });
}
