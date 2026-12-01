-- DropIndex
DROP INDEX "Staff_email_key";

-- CreateIndex
CREATE UNIQUE INDEX "Staff_businessId_email_key" ON "Staff"("businessId", "email");
