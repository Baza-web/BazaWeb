-- Phase 2Z: randomized holdout measurement and controlled budget proposals
CREATE TABLE "MarketingIncrementalityTest" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"campaignId" TEXT NOT NULL,"name" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'DRAFT',"treatmentPercent" INTEGER NOT NULL DEFAULT 80,
 "outcomeWindowDays" INTEGER NOT NULL DEFAULT 30,"minimumSamplePerArm" INTEGER NOT NULL DEFAULT 50,
 "currency" TEXT NOT NULL,"createdById" TEXT NOT NULL,"approvedById" TEXT,
 "approvedAt" TIMESTAMP(3),"startedAt" TIMESTAMP(3),"endedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MarketingIncrementalityTest_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "MarketingIncrementalityAssignment" (
 "id" TEXT NOT NULL,"testId" TEXT NOT NULL,"businessId" TEXT NOT NULL,"customerId" TEXT NOT NULL,
 "recipientId" TEXT,"arm" TEXT NOT NULL,"assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "MarketingIncrementalityAssignment_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "MarketingIncrementalityOutcome" (
 "id" TEXT NOT NULL,"testId" TEXT NOT NULL,"assignmentId" TEXT NOT NULL,"businessId" TEXT NOT NULL,
 "customerId" TEXT NOT NULL,"revenueAmount" DOUBLE PRECISION NOT NULL,"grossProfitAmount" DOUBLE PRECISION NOT NULL,
 "currency" TEXT NOT NULL,"transactionReference" TEXT NOT NULL,"outcomeAt" TIMESTAMP(3) NOT NULL,
 "evidenceNote" TEXT NOT NULL,"recordedById" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "MarketingIncrementalityOutcome_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "MarketingBudgetProposal" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"name" TEXT NOT NULL,"currency" TEXT NOT NULL,
 "rationale" TEXT NOT NULL,"sourceChannel" "CustomerChannel" NOT NULL,"destinationChannel" "CustomerChannel" NOT NULL,
 "amount" DOUBLE PRECISION NOT NULL,"status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
 "createdById" TEXT NOT NULL,"approvedById" TEXT,"approvedAt" TIMESTAMP(3),"decisionNote" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MarketingBudgetProposal_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MarketingIncrementalityAssignment_testId_customerId_key" ON "MarketingIncrementalityAssignment"("testId","customerId");
CREATE UNIQUE INDEX "MarketingIncrementalityOutcome_assignmentId_key" ON "MarketingIncrementalityOutcome"("assignmentId");
CREATE INDEX "MarketingIncrementalityTest_businessId_status_createdAt_idx" ON "MarketingIncrementalityTest"("businessId","status","createdAt");
CREATE INDEX "MarketingIncrementalityAssignment_businessId_arm_idx" ON "MarketingIncrementalityAssignment"("businessId","arm");
CREATE INDEX "MarketingIncrementalityOutcome_businessId_testId_outcomeAt_idx" ON "MarketingIncrementalityOutcome"("businessId","testId","outcomeAt");
CREATE INDEX "MarketingBudgetProposal_businessId_status_createdAt_idx" ON "MarketingBudgetProposal"("businessId","status","createdAt");
ALTER TABLE "MarketingIncrementalityTest" ADD CONSTRAINT "MarketingIncrementalityTest_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingIncrementalityAssignment" ADD CONSTRAINT "MarketingIncrementalityAssignment_testId_fkey" FOREIGN KEY ("testId") REFERENCES "MarketingIncrementalityTest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingIncrementalityAssignment" ADD CONSTRAINT "MarketingIncrementalityAssignment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingIncrementalityOutcome" ADD CONSTRAINT "MarketingIncrementalityOutcome_testId_fkey" FOREIGN KEY ("testId") REFERENCES "MarketingIncrementalityTest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingIncrementalityOutcome" ADD CONSTRAINT "MarketingIncrementalityOutcome_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "MarketingIncrementalityAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingIncrementalityOutcome" ADD CONSTRAINT "MarketingIncrementalityOutcome_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingBudgetProposal" ADD CONSTRAINT "MarketingBudgetProposal_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
