"use server";

import { CURRENCY_CODES } from "@/lib/currency";
import { z } from "zod";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { hashPassword } from "@/lib/auth";
import { assertStrongOwnerPassword, slugify } from "@/lib/provisioning";
import { db, unscopedDb } from "@/lib/db";
import { getStripe, priceIdForPlan, TRIAL_DAYS, PAID_PLANS } from "@/lib/stripe";

const planSchema = z.enum(PAID_PLANS);

const schema = z.object({
  plan: planSchema,
  businessName: z.string().trim().min(1),
  ownerName: z.string().trim().optional(),
  ownerEmail: z.string().trim().email(),
  ownerPassword: z.string().min(1),
  currency: z.enum(CURRENCY_CODES),
  /** Which menu they start with; a missing or unknown answer means the full one. */
  kind: z.enum(["SHOP", "TRADER"]).catch("SHOP"),
});

/** Same fallback qr.ts uses — kept local to avoid a cross-file refactor for one helper. */
async function appUrl() {
  const base = process.env.NEXT_PUBLIC_APP_URL;
  if (base) return base.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) throw new Error("Couldn't determine this site's public URL.");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

export async function signup(formData: FormData) {
  const parsed = schema.safeParse({
    plan: formData.get("plan"),
    businessName: formData.get("businessName"),
    ownerName: formData.get("ownerName"),
    ownerEmail: formData.get("ownerEmail"),
    ownerPassword: formData.get("ownerPassword"),
    currency: formData.get("currency"),
    kind: formData.get("kind"),
  });

  if (!parsed.success) {
    redirect(`/signup?plan=${formData.get("plan")}&error=` + encodeURIComponent("Fill in every field with a valid email."));
  }

  const { plan, businessName, ownerName, ownerEmail, ownerPassword, currency, kind } = parsed.data;

  try {
    assertStrongOwnerPassword(ownerPassword);
  } catch (err) {
    redirect(`/signup?plan=${plan}&error=` + encodeURIComponent((err as Error).message));
  }

  // Check early so a doomed signup never reaches Stripe Checkout at all.
  const slug = slugify(businessName);
  const existing = (await db.business.findUnique({ where: { slug }, select: { id: true } })) ?? (await unscopedDb.brand.findUnique({ where: { marketSlug: slug }, select: { id: true } }));
  if (existing) {
    redirect(
      `/signup?plan=${plan}&error=` +
        encodeURIComponent(`A business named "${businessName}" already exists — pick a different name.`),
    );
  }

  // Hash now, before the browser ever leaves this server — see
  // provisionBusinessFromCheckout's doc comment for why a hash (not the raw
  // password) is what travels through Stripe Checkout session metadata.
  const passwordHash = await hashPassword(ownerPassword);
  const base = await appUrl();

  let checkoutUrl: string | null;
  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer_email: ownerEmail,
      line_items: [{ price: priceIdForPlan(plan), quantity: 1 }],
      subscription_data: { trial_period_days: TRIAL_DAYS },
      payment_method_collection: "always",
      success_url: `${base}/signup/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/signup?plan=${plan}&canceled=1`,
      metadata: {
        businessName,
        ownerEmail,
        ownerName: ownerName ?? "",
        passwordHash,
        plan,
        currency,
        kind,
      },
    });
    checkoutUrl = session.url;
  } catch (err) {
    redirect(`/signup?plan=${plan}&error=` + encodeURIComponent((err as Error).message));
  }

  if (!checkoutUrl) {
    redirect(`/signup?plan=${plan}&error=` + encodeURIComponent("Couldn't start checkout — try again."));
  }

  redirect(checkoutUrl);
}
