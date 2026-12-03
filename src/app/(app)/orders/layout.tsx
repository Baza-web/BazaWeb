import type { ReactNode } from "react";
import { hasPlanFeature, FEATURE_MIN_PLAN_LABEL } from "@/lib/planLimits";
import { PlanUpgradeNotice } from "@/components/PlanUpgradeNotice";

export default async function OrdersLayout({ children }: { children: ReactNode }) {
  if (!(await hasPlanFeature("orders"))) {
    return <PlanUpgradeNotice feature="Orders Handling" minPlan={FEATURE_MIN_PLAN_LABEL.orders} />;
  }
  return <>{children}</>;
}
