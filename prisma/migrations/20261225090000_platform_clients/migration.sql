-- CreateTable
CREATE TABLE "PlatformClient" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "notes" TEXT,
    "businessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientAccess" (
    "id" TEXT NOT NULL,
    "system" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "accountName" TEXT,
    "clientId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "changedByEmail" TEXT,
    "changedAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformConnection" (
    "system" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "onlyListed" BOOLEAN NOT NULL DEFAULT false,
    "createdByEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "PlatformConnection_pkey" PRIMARY KEY ("system")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlatformClient_businessId_key" ON "PlatformClient"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientAccess_system_account_key" ON "ClientAccess"("system", "account");

-- CreateIndex
CREATE UNIQUE INDEX "ClientAccess_clientId_system_key" ON "ClientAccess"("clientId", "system");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformConnection_keyHash_key" ON "PlatformConnection"("keyHash");

-- AddForeignKey
ALTER TABLE "PlatformClient" ADD CONSTRAINT "PlatformClient_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientAccess" ADD CONSTRAINT "ClientAccess_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "PlatformClient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Every business already here goes on the list, with its first Owner as the contact.
INSERT INTO "PlatformClient" ("id", "name", "contactName", "email", "businessId", "updatedAt")
SELECT gen_random_uuid()::text, b."name", o."name", o."email", b."id", now()
FROM "Business" b
LEFT JOIN LATERAL (
  SELECT s."name", s."email" FROM "Staff" s
  WHERE s."businessId" = b."id" AND s."role" = 'OWNER' AND s."active"
  ORDER BY s."createdAt" LIMIT 1
) o ON true;

-- "active" now also decides who may sign in. The first business is the platform owner's own.
UPDATE "Business" SET "active" = true
WHERE NOT "active" AND "id" = (SELECT "id" FROM "Business" ORDER BY "createdAt" LIMIT 1);
