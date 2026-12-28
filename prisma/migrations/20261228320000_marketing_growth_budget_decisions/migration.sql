-- Phase 3D: approval-gated marketing budget decisions
CREATE TABLE "MarketingBudgetDecision" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"currency" TEXT NOT NULL,"periodStart" TIMESTAMP(3) NOT NULL,"periodEnd" TIMESTAMP(3) NOT NULL,
"currentMetaBudget" DOUBLE PRECISION NOT NULL,"currentGoogleBudget" DOUBLE PRECISION NOT NULL,"proposedMetaBudget" DOUBLE PRECISION NOT NULL,"proposedGoogleBudget" DOUBLE PRECISION NOT NULL,
"maxShiftPercent" DOUBLE PRECISION NOT NULL,"rationale" TEXT NOT NULL,"evidenceJson" JSONB NOT NULL,"confidenceLabel" TEXT NOT NULL,
"status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',"createdById" TEXT NOT NULL,"decidedById" TEXT,"decidedAt" TIMESTAMP(3),"decisionNote" TEXT,
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "MarketingBudgetDecision_pkey" PRIMARY KEY ("id"));
CREATE INDEX "MarketingBudgetDecision_businessId_status_createdAt_idx" ON "MarketingBudgetDecision"("businessId","status","createdAt");
ALTER TABLE "MarketingBudgetDecision" ADD CONSTRAINT "MarketingBudgetDecision_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
