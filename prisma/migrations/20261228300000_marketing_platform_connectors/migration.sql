-- Phase 3B: encrypted platform connections and sync audit
CREATE TABLE "MarketingPlatformConnection" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"provider" TEXT NOT NULL,"externalAccountId" TEXT NOT NULL,
 "accountLabel" TEXT,"encryptedCredential" TEXT NOT NULL,"status" TEXT NOT NULL DEFAULT 'CONNECTED',
 "lastSyncAt" TIMESTAMP(3),"lastError" TEXT,"connectedById" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MarketingPlatformConnection_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "MarketingPlatformSyncRun" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"connectionId" TEXT NOT NULL,"provider" TEXT NOT NULL,
 "status" TEXT NOT NULL,"recordsImported" INTEGER NOT NULL DEFAULT 0,"duplicates" INTEGER NOT NULL DEFAULT 0,
 "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"finishedAt" TIMESTAMP(3),"errorMessage" TEXT,
 CONSTRAINT "MarketingPlatformSyncRun_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MarketingPlatformConnection_businessId_provider_externalAccountId_key" ON "MarketingPlatformConnection"("businessId","provider","externalAccountId");
CREATE INDEX "MarketingPlatformConnection_businessId_provider_status_idx" ON "MarketingPlatformConnection"("businessId","provider","status");
CREATE INDEX "MarketingPlatformSyncRun_businessId_startedAt_idx" ON "MarketingPlatformSyncRun"("businessId","startedAt");
CREATE INDEX "MarketingPlatformSyncRun_connectionId_status_idx" ON "MarketingPlatformSyncRun"("connectionId","status");
ALTER TABLE "MarketingPlatformConnection" ADD CONSTRAINT "MarketingPlatformConnection_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingPlatformSyncRun" ADD CONSTRAINT "MarketingPlatformSyncRun_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingPlatformSyncRun" ADD CONSTRAINT "MarketingPlatformSyncRun_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "MarketingPlatformConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
