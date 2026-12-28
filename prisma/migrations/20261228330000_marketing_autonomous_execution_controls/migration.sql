-- Phase 3E: guarded marketing execution policy and audit
CREATE TABLE "MarketingExecutionPolicy" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"enabled" BOOLEAN NOT NULL DEFAULT false,"killSwitch" BOOLEAN NOT NULL DEFAULT true,
"maxChangePercent" DOUBLE PRECISION NOT NULL DEFAULT 5,"maxDailyBudget" DOUBLE PRECISION NOT NULL DEFAULT 0,
"allowedProviders" JSONB NOT NULL DEFAULT '[]',"updatedById" TEXT NOT NULL,"updatedAt" TIMESTAMP(3) NOT NULL,
CONSTRAINT "MarketingExecutionPolicy_pkey" PRIMARY KEY ("id"));
CREATE TABLE "MarketingExecutionEvent" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"decisionId" TEXT,"provider" TEXT NOT NULL,"externalBudgetId" TEXT NOT NULL,"action" TEXT NOT NULL,"status" TEXT NOT NULL,
"previousBudget" DOUBLE PRECISION,"requestedBudget" DOUBLE PRECISION,"currency" TEXT,"providerReference" TEXT,"errorMessage" TEXT,"actorId" TEXT NOT NULL,
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "MarketingExecutionEvent_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "MarketingExecutionPolicy_businessId_key" ON "MarketingExecutionPolicy"("businessId");
CREATE INDEX "MarketingExecutionEvent_businessId_createdAt_idx" ON "MarketingExecutionEvent"("businessId","createdAt");
CREATE INDEX "MarketingExecutionEvent_businessId_status_createdAt_idx" ON "MarketingExecutionEvent"("businessId","status","createdAt");
ALTER TABLE "MarketingExecutionPolicy" ADD CONSTRAINT "MarketingExecutionPolicy_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingExecutionEvent" ADD CONSTRAINT "MarketingExecutionEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
