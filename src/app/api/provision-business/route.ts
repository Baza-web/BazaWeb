import { CURRENCY_CODES, isCurrencyCode } from "@/lib/currency";
import { NextResponse } from "next/server";
import { BusinessSlugTakenError, provisionBusiness } from "@/lib/provisioning";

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
  const ownerName = searchParams.get("ownerName")?.trim() || undefined;
  const branchName = searchParams.get("branchName")?.trim() || undefined;

  const currency = searchParams.get("currency")?.trim().toUpperCase();
  if (currency && !isCurrencyCode(currency)) {
    return NextResponse.json({ error: `currency must be one of ${CURRENCY_CODES.join(", ")}.` }, { status: 400 });
  }

  if (!businessName || !ownerEmail || !ownerPassword) {
    return NextResponse.json(
      { error: "businessName, ownerEmail, and ownerPassword are required query parameters." },
      { status: 400 },
    );
  }

  try {
    const { business, branch, owner } = await provisionBusiness({
      businessName,
      ownerEmail,
      ownerPassword,
      ownerName,
      branchName,
      currency: isCurrencyCode(currency) ? currency : undefined,
    });
    return NextResponse.json({
      message: `Business "${business.name}" created. Sign in with the owner email/password below; change the password after first login.`,
      businessId: business.id,
      businessName: business.name,
      branch: branch.name,
      ownerEmail: owner.email,
    });
  } catch (err) {
    if (err instanceof BusinessSlugTakenError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return NextResponse.json({ error: `ownerPassword: ${(err as Error).message}` }, { status: 400 });
  }
}
