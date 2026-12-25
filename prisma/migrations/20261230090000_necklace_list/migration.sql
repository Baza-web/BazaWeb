-- CreateTable
CREATE TABLE "NecklaceName" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "design" INTEGER,
    "widthMm" DOUBLE PRECISION NOT NULL DEFAULT 40,
    "making" TEXT NOT NULL DEFAULT 'crafting',
    "note" TEXT NOT NULL DEFAULT '',
    "listedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "printedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NecklaceName_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NecklaceName_businessId_printedAt_listedAt_idx" ON "NecklaceName"("businessId", "printedAt", "listedAt");

-- AddForeignKey
ALTER TABLE "NecklaceName" ADD CONSTRAINT "NecklaceName_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

