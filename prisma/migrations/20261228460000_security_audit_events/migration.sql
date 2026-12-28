CREATE TABLE "SecurityAuditEvent" (
 "id" TEXT NOT NULL,
 "businessId" TEXT NOT NULL,
 "actorStaffId" TEXT,
 "action" TEXT NOT NULL,
 "resourceType" TEXT NOT NULL,
 "resourceId" TEXT,
 "outcome" TEXT NOT NULL DEFAULT 'SUCCESS',
 "reason" TEXT,
 "ipAddressHash" TEXT,
 "userAgent" TEXT,
 "metadata" JSONB,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "SecurityAuditEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SecurityAuditEvent_businessId_createdAt_idx" ON "SecurityAuditEvent"("businessId","createdAt");
CREATE INDEX "SecurityAuditEvent_businessId_action_createdAt_idx" ON "SecurityAuditEvent"("businessId","action","createdAt");
CREATE INDEX "SecurityAuditEvent_businessId_actorStaffId_createdAt_idx" ON "SecurityAuditEvent"("businessId","actorStaffId","createdAt");
CREATE INDEX "SecurityAuditEvent_businessId_resourceType_resourceId_idx" ON "SecurityAuditEvent"("businessId","resourceType","resourceId");
ALTER TABLE "SecurityAuditEvent" ADD CONSTRAINT "SecurityAuditEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SecurityAuditEvent" ADD CONSTRAINT "SecurityAuditEvent_actorStaffId_fkey" FOREIGN KEY ("actorStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
