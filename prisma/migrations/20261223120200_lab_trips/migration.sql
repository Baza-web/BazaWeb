-- CreateTable
CREATE TABLE "LabTrip" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "tripNumber" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "labId" TEXT NOT NULL,
    "status" "CustodyJobStatus" NOT NULL DEFAULT 'OUT',
    "sentAt" TIMESTAMP(3) NOT NULL,
    "expectedReturnAt" TIMESTAMP(3),
    "sendNote" TEXT,
    "returnedAt" TIMESTAMP(3),
    "certificateNumber" TEXT,
    "returnNote" TEXT,
    "fee" DOUBLE PRECISION,
    "feeRecordedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelNote" TEXT,
    "sentById" TEXT NOT NULL,
    "receivedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LabTrip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LabTrip_businessId_status_sentAt_idx" ON "LabTrip"("businessId", "status", "sentAt");

-- CreateIndex
CREATE INDEX "LabTrip_itemId_status_idx" ON "LabTrip"("itemId", "status");

-- CreateIndex
CREATE INDEX "LabTrip_labId_idx" ON "LabTrip"("labId");

-- CreateIndex
CREATE UNIQUE INDEX "LabTrip_businessId_tripNumber_key" ON "LabTrip"("businessId", "tripNumber");

-- AddForeignKey
ALTER TABLE "LabTrip" ADD CONSTRAINT "LabTrip_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabTrip" ADD CONSTRAINT "LabTrip_labId_fkey" FOREIGN KEY ("labId") REFERENCES "ServiceParty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabTrip" ADD CONSTRAINT "LabTrip_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabTrip" ADD CONSTRAINT "LabTrip_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabTrip" ADD CONSTRAINT "LabTrip_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

