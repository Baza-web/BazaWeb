-- A business can connect several laboratories. Certificates and requests
-- remember which one they belong to; everything recorded so far belongs to
-- the one lab the business had connected.

DROP INDEX "GemLabIntegration_businessId_idx";
ALTER TABLE "GemLabIntegration" DROP COLUMN "laboratorySlug",
ALTER COLUMN "id" DROP DEFAULT;
CREATE UNIQUE INDEX "GemLabIntegration_businessId_laboratoryId_key" ON "GemLabIntegration"("businessId", "laboratoryId");

ALTER TABLE "GemLabCertificateLink" ADD COLUMN "laboratoryId" TEXT;
ALTER TABLE "GemLabSubmission" ADD COLUMN "laboratoryId" TEXT, ADD COLUMN "laboratoryName" TEXT;

UPDATE "GemLabCertificateLink" l SET "laboratoryId" = i."laboratoryId"
FROM "GemLabIntegration" i WHERE i."businessId" = l."businessId" AND i."laboratoryId" IS NOT NULL;

UPDATE "GemLabSubmission" s SET "laboratoryId" = i."laboratoryId", "laboratoryName" = i."laboratoryName"
FROM "GemLabIntegration" i WHERE i."businessId" = s."businessId" AND i."laboratoryId" IS NOT NULL;

-- Businesses whose lab is disconnected (or was never reached): until now the
-- only lab there could be was this one. Its id is filled in when it is next
-- connected (adoptUnassignedRows in src/lib/gemlab.ts matches on the name).
UPDATE "GemLabSubmission" SET "laboratoryName" = 'Gem Research Lab Ceylon' WHERE "laboratoryName" IS NULL;
ALTER TABLE "GemLabSubmission" ALTER COLUMN "laboratoryName" SET NOT NULL;
