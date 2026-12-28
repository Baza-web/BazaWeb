import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { hasPlanFeature, FEATURE_MIN_PLAN_LABEL } from "@/lib/planLimits";
import { PlanUpgradeNotice } from "@/components/PlanUpgradeNotice";

/** Main contains the page only, not its experiment client/API. Do not expose an unfinished workflow in this independent release. */
export default async function YouTubeExperimentsPage() {
  const session = await requireSessionOrRedirect();
  if (!canAccessCreativeHub(session.roles)) return <p className="p-6 text-sm">You do not have access to this workspace.</p>;
  if (!(await hasPlanFeature("creative"))) return <PlanUpgradeNotice feature="Creative Hub" minPlan={FEATURE_MIN_PLAN_LABEL.creative} />;
  return (
    <section className="card max-w-xl">
      <h1 className="font-semibold text-ink-900">YouTube content experiments</h1>
      <p className="mt-2 text-sm text-stone-500">This workspace is not available in this release yet. Experiment creation and execution remain disabled until the complete integration has been reviewed and verified.</p>
    </section>
  );
}
