-- DropForeignKey
ALTER TABLE "SocialPost" DROP CONSTRAINT "SocialPost_assignedToId_fkey";

-- AlterTable
ALTER TABLE "SocialPost" DROP COLUMN "assignedToId";

-- CreateTable
CREATE TABLE "_SocialPostAssignees" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "_SocialPostAssignees_AB_unique" ON "_SocialPostAssignees"("A", "B");

-- CreateIndex
CREATE INDEX "_SocialPostAssignees_B_index" ON "_SocialPostAssignees"("B");

-- AddForeignKey
ALTER TABLE "_SocialPostAssignees" ADD CONSTRAINT "_SocialPostAssignees_A_fkey" FOREIGN KEY ("A") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SocialPostAssignees" ADD CONSTRAINT "_SocialPostAssignees_B_fkey" FOREIGN KEY ("B") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
