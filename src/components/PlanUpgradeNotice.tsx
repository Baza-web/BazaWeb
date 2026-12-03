import Link from "next/link";
import { Crown } from "@/components/icons";

/** Shown instead of a gated route's real content when the current business's plan doesn't include that feature (see hasPlanFeature in src/lib/planLimits.ts). Mirrors the plain RBAC denial text's placement but as an upsell, not a dead end — the whole point of gating by plan is to convert, not just block. */
export function PlanUpgradeNotice({ feature, minPlan }: { feature: string; minPlan: string }) {
  return (
    <div className="card max-w-md">
      <Crown size={28} className="text-brand-500" aria-hidden="true" />
      <h1 className="mt-3 font-display text-lg font-semibold text-ink-900">{feature} is a {minPlan} feature</h1>
      <p className="mt-2 text-sm text-stone-500">
        Your current plan doesn&apos;t include {feature}. Upgrade to {minPlan} or higher to unlock it.
      </p>
      <Link href="/pricing" className="btn-primary mt-4 inline-block">
        Compare plans
      </Link>
    </div>
  );
}
