import type { Plan } from "@prisma/client";

/** Commercial tier policy independent of request/DB/provider code. Comped businesses retain their explicitly granted lifetime access. */
export type PlanFeature = "reports" | "purchasing" | "repairs" | "creative" | "qr" | "travel" | "orders" | "whatsapp";

const FEATURE_MIN_PLAN: Record<PlanFeature, Plan[]> = {
  reports: ["BASIC", "PRO"],
  purchasing: ["BASIC", "PRO"],
  repairs: ["BASIC", "PRO"],
  creative: ["PRO"],
  qr: ["PRO"],
  travel: ["PRO"],
  orders: ["PRO"],
  whatsapp: ["PRO"],
};


export function planAllowsFeature(business: { plan: Plan; grantedFree: boolean }, feature: PlanFeature): boolean {
  return business.grantedFree || FEATURE_MIN_PLAN[feature].includes(business.plan);
}
