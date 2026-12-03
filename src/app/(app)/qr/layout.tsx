import type { ReactNode } from "react";
import { hasPlanFeature, FEATURE_MIN_PLAN_LABEL } from "@/lib/planLimits";
import { PlanUpgradeNotice } from "@/components/PlanUpgradeNotice";

export default async function QrLayout({ children }: { children: ReactNode }) {
  if (!(await hasPlanFeature("qr"))) {
    return <PlanUpgradeNotice feature="QR Management" minPlan={FEATURE_MIN_PLAN_LABEL.qr} />;
  }
  return <>{children}</>;
}
