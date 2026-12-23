-- Who can see an item: the old on/off "featuredOnline" becomes three levels.
CREATE TYPE "ItemVisibility" AS ENUM ('SHOP', 'TRADE', 'PUBLIC');

ALTER TABLE "InventoryItem"
  ADD COLUMN "visibility" "ItemVisibility" NOT NULL DEFAULT 'SHOP',
  ADD COLUMN "publicShowPrice" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "tradePrice" DOUBLE PRECISION;

-- Everything already featured online stays exactly as visible as it was.
UPDATE "InventoryItem" SET "visibility" = 'PUBLIC' WHERE "featuredOnline" = true;

-- An edit still waiting for approval is applied later exactly as it was
-- stored, so its old field has to be renamed too or approving it would fail.
UPDATE "EditRequest"
SET "proposedData" = ("proposedData" - 'featuredOnline')
  || jsonb_build_object('visibility', CASE WHEN "proposedData"->>'featuredOnline' = 'true' THEN 'PUBLIC' ELSE 'SHOP' END)
WHERE "entityType" = 'INVENTORY' AND "status" = 'PENDING' AND "proposedData" ? 'featuredOnline';

ALTER TABLE "InventoryItem" DROP COLUMN "featuredOnline";

CREATE INDEX "InventoryItem_visibility_status_idx" ON "InventoryItem"("visibility", "status");

ALTER TABLE "Business"
  ADD COLUMN "tradeApprovedAt" TIMESTAMP(3),
  ADD COLUMN "tradeApprovedByEmail" TEXT;
