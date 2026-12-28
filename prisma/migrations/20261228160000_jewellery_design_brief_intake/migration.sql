CREATE TYPE "JewelleryDesignBriefStatus" AS ENUM ('DRAFT','CONCEPT_READY','SENT_FOR_APPROVAL','CUSTOMER_APPROVED','REVISION_REQUESTED');
CREATE TABLE "JewelleryDesignBrief" (
 "id" TEXT NOT NULL,
 "businessId" TEXT NOT NULL,
 "createdById" TEXT NOT NULL,
 "customerName" TEXT,
 "customerContact" TEXT,
 "sourceText" TEXT,
 "audioTranscript" TEXT,
 "referenceImages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
 "referenceAudioUrl" TEXT,
 "structuredBrief" JSONB NOT NULL,
 "generatedImageUrl" TEXT,
 "status" "JewelleryDesignBriefStatus" NOT NULL DEFAULT 'DRAFT',
 "revisionNote" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "JewelleryDesignBrief_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "JewelleryDesignBrief_businessId_status_createdAt_idx" ON "JewelleryDesignBrief"("businessId","status","createdAt");
CREATE INDEX "JewelleryDesignBrief_createdById_createdAt_idx" ON "JewelleryDesignBrief"("createdById","createdAt");
ALTER TABLE "JewelleryDesignBrief" ADD CONSTRAINT "JewelleryDesignBrief_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JewelleryDesignBrief" ADD CONSTRAINT "JewelleryDesignBrief_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
