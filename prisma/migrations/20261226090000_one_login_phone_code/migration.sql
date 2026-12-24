-- AlterTable
ALTER TABLE "PlatformConnection" ADD COLUMN     "ownerLastAt" TIMESTAMP(3),
ADD COLUMN     "ownerStaffId" TEXT;

-- CreateTable
CREATE TABLE "OneLoginPass" (
    "codeHash" TEXT NOT NULL,
    "system" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OneLoginPass_pkey" PRIMARY KEY ("codeHash")
);

-- CreateTable
CREATE TABLE "StaffPhoneCode" (
    "staffId" TEXT NOT NULL,
    "encryptedSecret" TEXT NOT NULL,
    "enabledAt" TIMESTAMP(3),
    "lastStep" INTEGER NOT NULL DEFAULT 0,
    "recoveryHashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffPhoneCode_pkey" PRIMARY KEY ("staffId")
);

-- CreateIndex
CREATE INDEX "OneLoginPass_staffId_idx" ON "OneLoginPass"("staffId");

-- CreateIndex
CREATE INDEX "OneLoginPass_expiresAt_idx" ON "OneLoginPass"("expiresAt");

-- CreateIndex
CREATE INDEX "PlatformConnection_ownerStaffId_idx" ON "PlatformConnection"("ownerStaffId");

-- AddForeignKey
ALTER TABLE "PlatformConnection" ADD CONSTRAINT "PlatformConnection_ownerStaffId_fkey" FOREIGN KEY ("ownerStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OneLoginPass" ADD CONSTRAINT "OneLoginPass_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPhoneCode" ADD CONSTRAINT "StaffPhoneCode_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

