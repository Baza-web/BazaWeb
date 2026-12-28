ALTER TABLE "JewelleryDesignBrief" ADD COLUMN "externalSourceId" TEXT;
CREATE UNIQUE INDEX "JewelleryDesignBrief_businessId_externalSourceId_key" ON "JewelleryDesignBrief"("businessId","externalSourceId");
