ALTER TABLE "SellAnythingEventInbox"
  ADD COLUMN "lastAttemptAt" TIMESTAMP(3),
  ADD COLUMN "nextAttemptAt" TIMESTAMP(3),
  ADD COLUMN "reconciliationStatus" TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "reconciliationNote" TEXT,
  ADD COLUMN "reconciledAt" TIMESTAMP(3);
