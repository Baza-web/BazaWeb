import type { ReactNode } from "react";
import { hasPlanFeature, FEATURE_MIN_PLAN_LABEL } from "@/lib/planLimits";
import { PlanUpgradeNotice } from "@/components/PlanUpgradeNotice";

export default async function ReportsLayout({ children }: { children: ReactNode }) {
  if (!(await hasPlanFeature("reports"))) {
    return <PlanUpgradeNotice feature="Reports" minPlan={FEATURE_MIN_PLAN_LABEL.reports} />;
  }
  return <>{children}</>;
}
