-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "askedPlan" "Plan",
ADD COLUMN     "askedPlanAt" TIMESTAMP(3),
ADD COLUMN     "trialClosedAt" TIMESTAMP(3),
ADD COLUMN     "trialEndsAt" TIMESTAMP(3),
ADD COLUMN     "trialPlan" "Plan";

