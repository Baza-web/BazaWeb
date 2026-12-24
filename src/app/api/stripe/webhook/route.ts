import { isCurrencyCode } from "@/lib/currency";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type Stripe from "stripe";
import { getStripe, planForPriceId, isPaidPlan } from "@/lib/stripe";
import { provisionBusinessFromCheckout, BusinessSlugTakenError } from "@/lib/provisioning";
import { db } from "@/lib/db";

/**
 * Stripe calls this directly (server-to-server) — never the browser. Signature
 * verification against STRIPE_WEBHOOK_SECRET is what makes that safe to trust;
 * without it anyone could POST a fake "payment succeeded" event here.
 */
export async function POST(request: NextRequest) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return NextResponse.json({ error: "STRIPE_WEBHOOK_SECRET isn't configured" }, { status: 500 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
  }

  const rawBody = await request.text();

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    return NextResponse.json({ error: `Signature verification failed: ${(err as Error).message}` }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const metadata = session.metadata ?? {};
      const { businessName, ownerEmail, ownerName, passwordHash, plan } = metadata as Record<string, string>;

      if (!businessName || !ownerEmail || !passwordHash || !isPaidPlan(plan)) {
        // Not one of our Checkout sessions (or metadata got stripped) — ignore rather than 500,
        // so an unrelated Stripe event on the same account can't fail the webhook as a whole.
        break;
      }

      const subscriptionId =
        typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
      const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;

      if (!subscriptionId || !customerId) break;

      try {
        await provisionBusinessFromCheckout({
          businessName,
          ownerEmail,
          passwordHash,
          ownerName: ownerName || undefined,
          currency: isCurrencyCode(session.metadata?.currency) ? session.metadata.currency : undefined,
          simpleMenu: session.metadata?.kind === "TRADER",
          plan,
          stripeCustomerId: customerId,
          stripeSubscriptionId: subscriptionId,
        });
      } catch (err) {
        // A business with this slug already exists (e.g. a retried webhook delivery,
        // or someone else grabbed the name between checkout and this event landing).
        // Stripe retries on non-2xx, which would just repeat the same failure forever,
        // so acknowledge it and let a human sort out the rare collision by hand rather
        // than get stuck in an infinite retry loop.
        if (!(err instanceof BusinessSlugTakenError)) throw err;
      }
      break;
    }

    case "customer.subscription.updated": {
      const subscription = event.data.object as Stripe.Subscription;
      const business = await db.business.findUnique({ where: { stripeSubscriptionId: subscription.id } });
      if (!business) break;

      const priceId = subscription.items.data[0]?.price.id;
      const plan = priceId ? planForPriceId(priceId) : null;
      const subscriptionStatus = subscription.status === "active" || subscription.status === "trialing" ? "ACTIVE" : "CANCELED";

      await db.business.update({
        where: { id: business.id },
        data: { ...(plan ? { plan } : {}), subscriptionStatus },
      });
      break;
    }

    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;
      await db.business.updateMany({
        where: { stripeSubscriptionId: subscription.id },
        data: { subscriptionStatus: "CANCELED" },
      });
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true });
}
