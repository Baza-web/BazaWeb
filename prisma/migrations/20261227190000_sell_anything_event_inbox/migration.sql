CREATE TYPE "SellAnythingEventStatus" AS ENUM ('RECEIVED', 'VALIDATED', 'REJECTED', 'PROCESSED');

CREATE TABLE "SellAnythingEventInbox" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "currency" TEXT NOT NULL,
  "amountMinor" INTEGER NOT NULL,
  "sourceReference" TEXT NOT NULL,
  "businessMappingKey" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "payloadSha256" TEXT NOT NULL,
  "status" "SellAnythingEventStatus" NOT NULL DEFAULT 'RECEIVED',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "lastErrorCode" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "validatedAt" TIMESTAMP(3),
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "SellAnythingEventInbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SellAnythingEventInbox_businessId_eventId_key"
  ON "SellAnythingEventInbox"("businessId", "eventId");
CREATE INDEX "SellAnythingEventInbox_businessId_status_receivedAt_idx"
  ON "SellAnythingEventInbox"("businessId", "status", "receivedAt");
CREATE INDEX "SellAnythingEventInbox_eventType_receivedAt_idx"
  ON "SellAnythingEventInbox"("eventType", "receivedAt");
CREATE INDEX "SellAnythingEventInbox_sourceReference_idx"
  ON "SellAnythingEventInbox"("sourceReference");
ALTER TABLE "SellAnythingEventInbox"
  ADD CONSTRAINT "SellAnythingEventInbox_businessId_fkey"
  FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
