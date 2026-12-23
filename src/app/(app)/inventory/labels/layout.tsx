import type { ReactNode } from "react";
import { requireSessionOrRedirect } from "@/lib/auth";
import { FEATURE_MIN_PLAN_LABEL } from "@/lib/planLimits";
import { hasItemLabelFeature } from "@/lib/itemQr";
import { PlanUpgradeNotice } from "@/components/PlanUpgradeNotice";

/** Item QR labels are part of the QR module, so they sit behind the same plan feature as /qr — see hasItemLabelFeature. Covers the designer and the templates page beneath it. */
export default async function InventoryLabelsLayout({ children }: { children: ReactNode }) {
  await requireSessionOrRedirect();
  if (!(await hasItemLabelFeature())) {
    return <PlanUpgradeNotice feature="QR label printing" minPlan={FEATURE_MIN_PLAN_LABEL.qr} />;
  }
  return <>{children}</>;
}
