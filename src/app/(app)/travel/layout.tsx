import type { ReactNode } from "react";
import { hasPlanFeature, FEATURE_MIN_PLAN_LABEL } from "@/lib/planLimits";
import { PlanUpgradeNotice } from "@/components/PlanUpgradeNotice";

export default async function TravelLayout({ children }: { children: ReactNode }) {
  if (!(await hasPlanFeature("travel"))) {
    return <PlanUpgradeNotice feature="Travel & Experiences" minPlan={FEATURE_MIN_PLAN_LABEL.travel} />;
  }
  return <>{children}</>;
}
