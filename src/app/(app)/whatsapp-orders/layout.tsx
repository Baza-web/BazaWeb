import type { ReactNode } from "react";
import { hasPlanFeature, FEATURE_MIN_PLAN_LABEL } from "@/lib/planLimits";
import { PlanUpgradeNotice } from "@/components/PlanUpgradeNotice";

export default async function WhatsAppOrdersLayout({ children }: { children: ReactNode }) {
  if (!(await hasPlanFeature("whatsapp"))) {
    return <PlanUpgradeNotice feature="WhatsApp Orders" minPlan={FEATURE_MIN_PLAN_LABEL.whatsapp} />;
  }
  return <>{children}</>;
}
