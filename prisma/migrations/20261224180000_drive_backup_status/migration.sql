-- AlterTable
ALTER TABLE "GoogleDriveConnection" ADD COLUMN     "lastBackupAttemptAt" TIMESTAMP(3),
ADD COLUMN     "lastBackupPhotosSkipped" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastBackupProblem" TEXT,
ADD COLUMN     "lastBackupSuccessAt" TIMESTAMP(3);

