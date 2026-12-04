import type { ReactNode } from "react";
import { hasPlanFeature, FEATURE_MIN_PLAN_LABEL } from "@/lib/planLimits";
import { PlanUpgradeNotice } from "@/components/PlanUpgradeNotice";

export default async function PurchasingLayout({ children }: { children: ReactNode }) {
  if (!(await hasPlanFeature("purchasing"))) {
    return <PlanUpgradeNotice feature="Purchasing" minPlan={FEATURE_MIN_PLAN_LABEL.purchasing} />;
  }
  return <>{children}</>;
}
