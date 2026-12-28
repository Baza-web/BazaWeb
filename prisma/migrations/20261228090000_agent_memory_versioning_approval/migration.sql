CREATE TYPE "AgentLifecycleStatus" AS ENUM ('ACTIVE', 'ARCHIVED');
CREATE TYPE "AgentRunStatus" AS ENUM ('NEEDS_REVIEW', 'APPROVED', 'REJECTED');
CREATE TYPE "AgentReviewDecision" AS ENUM ('APPROVED', 'REJECTED', 'REVISION_REQUESTED');

CREATE TABLE "AgentDefinition" (
  "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "brandId" TEXT,
  "name" TEXT NOT NULL, "slug" TEXT NOT NULL, "description" TEXT,
  "status" "AgentLifecycleStatus" NOT NULL DEFAULT 'ACTIVE',
  "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AgentDefinition_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AgentVersion" (
  "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "agentId" TEXT NOT NULL,
  "version" INTEGER NOT NULL, "systemPrompt" TEXT NOT NULL, "userPrompt" TEXT,
  "configuration" JSONB NOT NULL DEFAULT '{}', "changeNote" TEXT, "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AgentVersion_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AgentRun" (
  "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "agentId" TEXT NOT NULL, "versionId" TEXT NOT NULL,
  "status" "AgentRunStatus" NOT NULL DEFAULT 'NEEDS_REVIEW', "input" JSONB NOT NULL, "output" JSONB NOT NULL,
  "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AgentRun_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AgentReview" (
  "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "runId" TEXT NOT NULL,
  "decision" "AgentReviewDecision" NOT NULL, "comment" TEXT, "reviewerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AgentReview_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AgentMemory" (
  "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "agentId" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'GENERAL', "content" TEXT NOT NULL, "sourceNote" TEXT,
  "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AgentMemory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AgentDefinition_businessId_slug_key" ON "AgentDefinition"("businessId","slug");
CREATE INDEX "AgentDefinition_businessId_brandId_idx" ON "AgentDefinition"("businessId","brandId");
CREATE UNIQUE INDEX "AgentVersion_agentId_version_key" ON "AgentVersion"("agentId","version");
CREATE INDEX "AgentVersion_businessId_agentId_createdAt_idx" ON "AgentVersion"("businessId","agentId","createdAt");
CREATE INDEX "AgentRun_businessId_status_createdAt_idx" ON "AgentRun"("businessId","status","createdAt");
CREATE INDEX "AgentRun_agentId_createdAt_idx" ON "AgentRun"("agentId","createdAt");
CREATE INDEX "AgentReview_businessId_createdAt_idx" ON "AgentReview"("businessId","createdAt");
CREATE INDEX "AgentReview_runId_createdAt_idx" ON "AgentReview"("runId","createdAt");
CREATE INDEX "AgentMemory_businessId_agentId_category_idx" ON "AgentMemory"("businessId","agentId","category");
ALTER TABLE "AgentDefinition" ADD CONSTRAINT "AgentDefinition_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentDefinition" ADD CONSTRAINT "AgentDefinition_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AgentDefinition" ADD CONSTRAINT "AgentDefinition_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentVersion" ADD CONSTRAINT "AgentVersion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentVersion" ADD CONSTRAINT "AgentVersion_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentVersion" ADD CONSTRAINT "AgentVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "AgentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentReview" ADD CONSTRAINT "AgentReview_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentReview" ADD CONSTRAINT "AgentReview_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentReview" ADD CONSTRAINT "AgentReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
