import type { ReactNode } from "react";
import { hasPlanFeature, FEATURE_MIN_PLAN_LABEL } from "@/lib/planLimits";
import { PlanUpgradeNotice } from "@/components/PlanUpgradeNotice";

export default async function RepairsLayout({ children }: { children: ReactNode }) {
  if (!(await hasPlanFeature("repairs"))) {
    return <PlanUpgradeNotice feature="Repairs & Custom Orders" minPlan={FEATURE_MIN_PLAN_LABEL.repairs} />;
  }
  return <>{children}</>;
}
