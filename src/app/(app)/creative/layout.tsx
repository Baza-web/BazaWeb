import type { ReactNode } from "react";
import { hasPlanFeature, FEATURE_MIN_PLAN_LABEL } from "@/lib/planLimits";
import { PlanUpgradeNotice } from "@/components/PlanUpgradeNotice";

export default async function CreativeLayout({ children }: { children: ReactNode }) {
  if (!(await hasPlanFeature("creative"))) {
    return <PlanUpgradeNotice feature="Creative Hub" minPlan={FEATURE_MIN_PLAN_LABEL.creative} />;
  }
  return <>{children}</>;
}
