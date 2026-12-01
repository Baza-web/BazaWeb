-- CreateTable: Business (new top-level tenant model)
CREATE TABLE "Business" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Business_slug_key" ON "Business"("slug");

-- Seed the one existing business so every row below has a home.
INSERT INTO "Business" ("id", "name", "slug", "active", "createdAt") VALUES ('default-business', 'Baza Boutique', 'baza-boutique', true, CURRENT_TIMESTAMP);

-- Branch: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Branch" ADD COLUMN "businessId" TEXT;
UPDATE "Branch" SET "businessId" = 'default-business';
ALTER TABLE "Branch" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Branch_businessId_idx" ON "Branch"("businessId");
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Brand: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Brand" ADD COLUMN "businessId" TEXT;
UPDATE "Brand" SET "businessId" = 'default-business';
ALTER TABLE "Brand" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Brand_businessId_idx" ON "Brand"("businessId");
ALTER TABLE "Brand" ADD CONSTRAINT "Brand_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Project: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Project" ADD COLUMN "businessId" TEXT;
UPDATE "Project" SET "businessId" = 'default-business';
ALTER TABLE "Project" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Project_businessId_idx" ON "Project"("businessId");
ALTER TABLE "Project" ADD CONSTRAINT "Project_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Staff: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Staff" ADD COLUMN "businessId" TEXT;
UPDATE "Staff" SET "businessId" = 'default-business';
ALTER TABLE "Staff" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Staff_businessId_idx" ON "Staff"("businessId");
ALTER TABLE "Staff" ADD CONSTRAINT "Staff_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PerformanceReview: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "PerformanceReview" ADD COLUMN "businessId" TEXT;
UPDATE "PerformanceReview" SET "businessId" = 'default-business';
ALTER TABLE "PerformanceReview" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "PerformanceReview_businessId_idx" ON "PerformanceReview"("businessId");
ALTER TABLE "PerformanceReview" ADD CONSTRAINT "PerformanceReview_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- DisciplinaryRecord: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "DisciplinaryRecord" ADD COLUMN "businessId" TEXT;
UPDATE "DisciplinaryRecord" SET "businessId" = 'default-business';
ALTER TABLE "DisciplinaryRecord" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "DisciplinaryRecord_businessId_idx" ON "DisciplinaryRecord"("businessId");
ALTER TABLE "DisciplinaryRecord" ADD CONSTRAINT "DisciplinaryRecord_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- InventoryItem: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "InventoryItem" ADD COLUMN "businessId" TEXT;
UPDATE "InventoryItem" SET "businessId" = 'default-business';
ALTER TABLE "InventoryItem" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "InventoryItem_businessId_idx" ON "InventoryItem"("businessId");
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- InventoryAttributeOption: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "InventoryAttributeOption" ADD COLUMN "businessId" TEXT;
UPDATE "InventoryAttributeOption" SET "businessId" = 'default-business';
ALTER TABLE "InventoryAttributeOption" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "InventoryAttributeOption_businessId_idx" ON "InventoryAttributeOption"("businessId");
ALTER TABLE "InventoryAttributeOption" ADD CONSTRAINT "InventoryAttributeOption_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Customer: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Customer" ADD COLUMN "businessId" TEXT;
UPDATE "Customer" SET "businessId" = 'default-business';
ALTER TABLE "Customer" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Customer_businessId_idx" ON "Customer"("businessId");
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CustomerNote: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "CustomerNote" ADD COLUMN "businessId" TEXT;
UPDATE "CustomerNote" SET "businessId" = 'default-business';
ALTER TABLE "CustomerNote" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "CustomerNote_businessId_idx" ON "CustomerNote"("businessId");
ALTER TABLE "CustomerNote" ADD CONSTRAINT "CustomerNote_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CustomerActivity: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "CustomerActivity" ADD COLUMN "businessId" TEXT;
UPDATE "CustomerActivity" SET "businessId" = 'default-business';
ALTER TABLE "CustomerActivity" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "CustomerActivity_businessId_idx" ON "CustomerActivity"("businessId");
ALTER TABLE "CustomerActivity" ADD CONSTRAINT "CustomerActivity_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Sale: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Sale" ADD COLUMN "businessId" TEXT;
UPDATE "Sale" SET "businessId" = 'default-business';
ALTER TABLE "Sale" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Sale_businessId_idx" ON "Sale"("businessId");
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RewardProgramSettings: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "RewardProgramSettings" ADD COLUMN "businessId" TEXT;
UPDATE "RewardProgramSettings" SET "businessId" = 'default-business';
ALTER TABLE "RewardProgramSettings" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "RewardProgramSettings_businessId_idx" ON "RewardProgramSettings"("businessId");
ALTER TABLE "RewardProgramSettings" ADD CONSTRAINT "RewardProgramSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RewardTransaction: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "RewardTransaction" ADD COLUMN "businessId" TEXT;
UPDATE "RewardTransaction" SET "businessId" = 'default-business';
ALTER TABLE "RewardTransaction" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "RewardTransaction_businessId_idx" ON "RewardTransaction"("businessId");
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- SaleItem: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "SaleItem" ADD COLUMN "businessId" TEXT;
UPDATE "SaleItem" SET "businessId" = 'default-business';
ALTER TABLE "SaleItem" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "SaleItem_businessId_idx" ON "SaleItem"("businessId");
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Expense: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Expense" ADD COLUMN "businessId" TEXT;
UPDATE "Expense" SET "businessId" = 'default-business';
ALTER TABLE "Expense" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Expense_businessId_idx" ON "Expense"("businessId");
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Budget: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Budget" ADD COLUMN "businessId" TEXT;
UPDATE "Budget" SET "businessId" = 'default-business';
ALTER TABLE "Budget" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Budget_businessId_idx" ON "Budget"("businessId");
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- LedgerEntry: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "LedgerEntry" ADD COLUMN "businessId" TEXT;
UPDATE "LedgerEntry" SET "businessId" = 'default-business';
ALTER TABLE "LedgerEntry" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "LedgerEntry_businessId_idx" ON "LedgerEntry"("businessId");
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Task: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Task" ADD COLUMN "businessId" TEXT;
UPDATE "Task" SET "businessId" = 'default-business';
ALTER TABLE "Task" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Task_businessId_idx" ON "Task"("businessId");
ALTER TABLE "Task" ADD CONSTRAINT "Task_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- TaskComment: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "TaskComment" ADD COLUMN "businessId" TEXT;
UPDATE "TaskComment" SET "businessId" = 'default-business';
ALTER TABLE "TaskComment" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "TaskComment_businessId_idx" ON "TaskComment"("businessId");
ALTER TABLE "TaskComment" ADD CONSTRAINT "TaskComment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Message: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Message" ADD COLUMN "businessId" TEXT;
UPDATE "Message" SET "businessId" = 'default-business';
ALTER TABLE "Message" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Message_businessId_idx" ON "Message"("businessId");
ALTER TABLE "Message" ADD CONSTRAINT "Message_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Notification: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Notification" ADD COLUMN "businessId" TEXT;
UPDATE "Notification" SET "businessId" = 'default-business';
ALTER TABLE "Notification" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Notification_businessId_idx" ON "Notification"("businessId");
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PushSubscription: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "PushSubscription" ADD COLUMN "businessId" TEXT;
UPDATE "PushSubscription" SET "businessId" = 'default-business';
ALTER TABLE "PushSubscription" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "PushSubscription_businessId_idx" ON "PushSubscription"("businessId");
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- LeaveRequest: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "LeaveRequest" ADD COLUMN "businessId" TEXT;
UPDATE "LeaveRequest" SET "businessId" = 'default-business';
ALTER TABLE "LeaveRequest" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "LeaveRequest_businessId_idx" ON "LeaveRequest"("businessId");
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- LeaveEntitlement: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "LeaveEntitlement" ADD COLUMN "businessId" TEXT;
UPDATE "LeaveEntitlement" SET "businessId" = 'default-business';
ALTER TABLE "LeaveEntitlement" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "LeaveEntitlement_businessId_idx" ON "LeaveEntitlement"("businessId");
ALTER TABLE "LeaveEntitlement" ADD CONSTRAINT "LeaveEntitlement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OnboardingTask: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "OnboardingTask" ADD COLUMN "businessId" TEXT;
UPDATE "OnboardingTask" SET "businessId" = 'default-business';
ALTER TABLE "OnboardingTask" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "OnboardingTask_businessId_idx" ON "OnboardingTask"("businessId");
ALTER TABLE "OnboardingTask" ADD CONSTRAINT "OnboardingTask_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AttendanceLog: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "AttendanceLog" ADD COLUMN "businessId" TEXT;
UPDATE "AttendanceLog" SET "businessId" = 'default-business';
ALTER TABLE "AttendanceLog" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "AttendanceLog_businessId_idx" ON "AttendanceLog"("businessId");
ALTER TABLE "AttendanceLog" ADD CONSTRAINT "AttendanceLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RepairOrder: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "RepairOrder" ADD COLUMN "businessId" TEXT;
UPDATE "RepairOrder" SET "businessId" = 'default-business';
ALTER TABLE "RepairOrder" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "RepairOrder_businessId_idx" ON "RepairOrder"("businessId");
ALTER TABLE "RepairOrder" ADD CONSTRAINT "RepairOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Supplier: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Supplier" ADD COLUMN "businessId" TEXT;
UPDATE "Supplier" SET "businessId" = 'default-business';
ALTER TABLE "Supplier" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Supplier_businessId_idx" ON "Supplier"("businessId");
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PurchaseOrder: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "PurchaseOrder" ADD COLUMN "businessId" TEXT;
UPDATE "PurchaseOrder" SET "businessId" = 'default-business';
ALTER TABLE "PurchaseOrder" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "PurchaseOrder_businessId_idx" ON "PurchaseOrder"("businessId");
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PurchaseOrderItem: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "PurchaseOrderItem" ADD COLUMN "businessId" TEXT;
UPDATE "PurchaseOrderItem" SET "businessId" = 'default-business';
ALTER TABLE "PurchaseOrderItem" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "PurchaseOrderItem_businessId_idx" ON "PurchaseOrderItem"("businessId");
ALTER TABLE "PurchaseOrderItem" ADD CONSTRAINT "PurchaseOrderItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- StaffGroup: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "StaffGroup" ADD COLUMN "businessId" TEXT;
UPDATE "StaffGroup" SET "businessId" = 'default-business';
ALTER TABLE "StaffGroup" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "StaffGroup_businessId_idx" ON "StaffGroup"("businessId");
ALTER TABLE "StaffGroup" ADD CONSTRAINT "StaffGroup_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- SocialPost: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "SocialPost" ADD COLUMN "businessId" TEXT;
UPDATE "SocialPost" SET "businessId" = 'default-business';
ALTER TABLE "SocialPost" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "SocialPost_businessId_idx" ON "SocialPost"("businessId");
ALTER TABLE "SocialPost" ADD CONSTRAINT "SocialPost_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- GroupMessage: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "GroupMessage" ADD COLUMN "businessId" TEXT;
UPDATE "GroupMessage" SET "businessId" = 'default-business';
ALTER TABLE "GroupMessage" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "GroupMessage_businessId_idx" ON "GroupMessage"("businessId");
ALTER TABLE "GroupMessage" ADD CONSTRAINT "GroupMessage_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- SalesTarget: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "SalesTarget" ADD COLUMN "businessId" TEXT;
UPDATE "SalesTarget" SET "businessId" = 'default-business';
ALTER TABLE "SalesTarget" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "SalesTarget_businessId_idx" ON "SalesTarget"("businessId");
ALTER TABLE "SalesTarget" ADD CONSTRAINT "SalesTarget_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Broker: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Broker" ADD COLUMN "businessId" TEXT;
UPDATE "Broker" SET "businessId" = 'default-business';
ALTER TABLE "Broker" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Broker_businessId_idx" ON "Broker"("businessId");
ALTER TABLE "Broker" ADD CONSTRAINT "Broker_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- BrokerMemo: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "BrokerMemo" ADD COLUMN "businessId" TEXT;
UPDATE "BrokerMemo" SET "businessId" = 'default-business';
ALTER TABLE "BrokerMemo" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "BrokerMemo_businessId_idx" ON "BrokerMemo"("businessId");
ALTER TABLE "BrokerMemo" ADD CONSTRAINT "BrokerMemo_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- BrokerMemoItem: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "BrokerMemoItem" ADD COLUMN "businessId" TEXT;
UPDATE "BrokerMemoItem" SET "businessId" = 'default-business';
ALTER TABLE "BrokerMemoItem" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "BrokerMemoItem_businessId_idx" ON "BrokerMemoItem"("businessId");
ALTER TABLE "BrokerMemoItem" ADD CONSTRAINT "BrokerMemoItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- BrokerMemoEditRequest: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "BrokerMemoEditRequest" ADD COLUMN "businessId" TEXT;
UPDATE "BrokerMemoEditRequest" SET "businessId" = 'default-business';
ALTER TABLE "BrokerMemoEditRequest" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "BrokerMemoEditRequest_businessId_idx" ON "BrokerMemoEditRequest"("businessId");
ALTER TABLE "BrokerMemoEditRequest" ADD CONSTRAINT "BrokerMemoEditRequest_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PayrollRun: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "PayrollRun" ADD COLUMN "businessId" TEXT;
UPDATE "PayrollRun" SET "businessId" = 'default-business';
ALTER TABLE "PayrollRun" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "PayrollRun_businessId_idx" ON "PayrollRun"("businessId");
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- DeletionRequest: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "DeletionRequest" ADD COLUMN "businessId" TEXT;
UPDATE "DeletionRequest" SET "businessId" = 'default-business';
ALTER TABLE "DeletionRequest" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "DeletionRequest_businessId_idx" ON "DeletionRequest"("businessId");
ALTER TABLE "DeletionRequest" ADD CONSTRAINT "DeletionRequest_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- EditRequest: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "EditRequest" ADD COLUMN "businessId" TEXT;
UPDATE "EditRequest" SET "businessId" = 'default-business';
ALTER TABLE "EditRequest" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "EditRequest_businessId_idx" ON "EditRequest"("businessId");
ALTER TABLE "EditRequest" ADD CONSTRAINT "EditRequest_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- GoogleDriveConnection: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "GoogleDriveConnection" ADD COLUMN "businessId" TEXT;
UPDATE "GoogleDriveConnection" SET "businessId" = 'default-business';
ALTER TABLE "GoogleDriveConnection" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "GoogleDriveConnection_businessId_idx" ON "GoogleDriveConnection"("businessId");
ALTER TABLE "GoogleDriveConnection" ADD CONSTRAINT "GoogleDriveConnection_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ImportBatch: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "ImportBatch" ADD COLUMN "businessId" TEXT;
UPDATE "ImportBatch" SET "businessId" = 'default-business';
ALTER TABLE "ImportBatch" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "ImportBatch_businessId_idx" ON "ImportBatch"("businessId");
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- GoogleMailConnection: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "GoogleMailConnection" ADD COLUMN "businessId" TEXT;
UPDATE "GoogleMailConnection" SET "businessId" = 'default-business';
ALTER TABLE "GoogleMailConnection" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "GoogleMailConnection_businessId_idx" ON "GoogleMailConnection"("businessId");
ALTER TABLE "GoogleMailConnection" ADD CONSTRAINT "GoogleMailConnection_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- EmailLog: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "EmailLog" ADD COLUMN "businessId" TEXT;
UPDATE "EmailLog" SET "businessId" = 'default-business';
ALTER TABLE "EmailLog" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "EmailLog_businessId_idx" ON "EmailLog"("businessId");
ALTER TABLE "EmailLog" ADD CONSTRAINT "EmailLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Account: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Account" ADD COLUMN "businessId" TEXT;
UPDATE "Account" SET "businessId" = 'default-business';
ALTER TABLE "Account" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Account_businessId_idx" ON "Account"("businessId");
ALTER TABLE "Account" ADD CONSTRAINT "Account_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- JournalEntry: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "JournalEntry" ADD COLUMN "businessId" TEXT;
UPDATE "JournalEntry" SET "businessId" = 'default-business';
ALTER TABLE "JournalEntry" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "JournalEntry_businessId_idx" ON "JournalEntry"("businessId");
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- JournalLine: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "JournalLine" ADD COLUMN "businessId" TEXT;
UPDATE "JournalLine" SET "businessId" = 'default-business';
ALTER TABLE "JournalLine" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "JournalLine_businessId_idx" ON "JournalLine"("businessId");
ALTER TABLE "JournalLine" ADD CONSTRAINT "JournalLine_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- BankStatementLine: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "BankStatementLine" ADD COLUMN "businessId" TEXT;
UPDATE "BankStatementLine" SET "businessId" = 'default-business';
ALTER TABLE "BankStatementLine" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "BankStatementLine_businessId_idx" ON "BankStatementLine"("businessId");
ALTER TABLE "BankStatementLine" ADD CONSTRAINT "BankStatementLine_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- VoiceProfile: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "VoiceProfile" ADD COLUMN "businessId" TEXT;
UPDATE "VoiceProfile" SET "businessId" = 'default-business';
ALTER TABLE "VoiceProfile" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "VoiceProfile_businessId_idx" ON "VoiceProfile"("businessId");
ALTER TABLE "VoiceProfile" ADD CONSTRAINT "VoiceProfile_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- VoiceGeneration: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "VoiceGeneration" ADD COLUMN "businessId" TEXT;
UPDATE "VoiceGeneration" SET "businessId" = 'default-business';
ALTER TABLE "VoiceGeneration" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "VoiceGeneration_businessId_idx" ON "VoiceGeneration"("businessId");
ALTER TABLE "VoiceGeneration" ADD CONSTRAINT "VoiceGeneration_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Tour: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Tour" ADD COLUMN "businessId" TEXT;
UPDATE "Tour" SET "businessId" = 'default-business';
ALTER TABLE "Tour" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Tour_businessId_idx" ON "Tour"("businessId");
ALTER TABLE "Tour" ADD CONSTRAINT "Tour_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Order: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "Order" ADD COLUMN "businessId" TEXT;
UPDATE "Order" SET "businessId" = 'default-business';
ALTER TABLE "Order" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "Order_businessId_idx" ON "Order"("businessId");
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OrderMetalSpec: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "OrderMetalSpec" ADD COLUMN "businessId" TEXT;
UPDATE "OrderMetalSpec" SET "businessId" = 'default-business';
ALTER TABLE "OrderMetalSpec" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "OrderMetalSpec_businessId_idx" ON "OrderMetalSpec"("businessId");
ALTER TABLE "OrderMetalSpec" ADD CONSTRAINT "OrderMetalSpec_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OrderGemstoneSpec: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "OrderGemstoneSpec" ADD COLUMN "businessId" TEXT;
UPDATE "OrderGemstoneSpec" SET "businessId" = 'default-business';
ALTER TABLE "OrderGemstoneSpec" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "OrderGemstoneSpec_businessId_idx" ON "OrderGemstoneSpec"("businessId");
ALTER TABLE "OrderGemstoneSpec" ADD CONSTRAINT "OrderGemstoneSpec_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OrderComponent: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "OrderComponent" ADD COLUMN "businessId" TEXT;
UPDATE "OrderComponent" SET "businessId" = 'default-business';
ALTER TABLE "OrderComponent" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "OrderComponent_businessId_idx" ON "OrderComponent"("businessId");
ALTER TABLE "OrderComponent" ADD CONSTRAINT "OrderComponent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- QCChecklistTemplate: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "QCChecklistTemplate" ADD COLUMN "businessId" TEXT;
UPDATE "QCChecklistTemplate" SET "businessId" = 'default-business';
ALTER TABLE "QCChecklistTemplate" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "QCChecklistTemplate_businessId_idx" ON "QCChecklistTemplate"("businessId");
ALTER TABLE "QCChecklistTemplate" ADD CONSTRAINT "QCChecklistTemplate_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- QCInspection: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "QCInspection" ADD COLUMN "businessId" TEXT;
UPDATE "QCInspection" SET "businessId" = 'default-business';
ALTER TABLE "QCInspection" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "QCInspection_businessId_idx" ON "QCInspection"("businessId");
ALTER TABLE "QCInspection" ADD CONSTRAINT "QCInspection_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- QCChecklistResult: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "QCChecklistResult" ADD COLUMN "businessId" TEXT;
UPDATE "QCChecklistResult" SET "businessId" = 'default-business';
ALTER TABLE "QCChecklistResult" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "QCChecklistResult_businessId_idx" ON "QCChecklistResult"("businessId");
ALTER TABLE "QCChecklistResult" ADD CONSTRAINT "QCChecklistResult_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- GoldCertificate: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "GoldCertificate" ADD COLUMN "businessId" TEXT;
UPDATE "GoldCertificate" SET "businessId" = 'default-business';
ALTER TABLE "GoldCertificate" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "GoldCertificate_businessId_idx" ON "GoldCertificate"("businessId");
ALTER TABLE "GoldCertificate" ADD CONSTRAINT "GoldCertificate_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OrderHandover: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "OrderHandover" ADD COLUMN "businessId" TEXT;
UPDATE "OrderHandover" SET "businessId" = 'default-business';
ALTER TABLE "OrderHandover" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "OrderHandover_businessId_idx" ON "OrderHandover"("businessId");
ALTER TABLE "OrderHandover" ADD CONSTRAINT "OrderHandover_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- WorkshopTool: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "WorkshopTool" ADD COLUMN "businessId" TEXT;
UPDATE "WorkshopTool" SET "businessId" = 'default-business';
ALTER TABLE "WorkshopTool" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "WorkshopTool_businessId_idx" ON "WorkshopTool"("businessId");
ALTER TABLE "WorkshopTool" ADD CONSTRAINT "WorkshopTool_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ToolMaintenanceLog: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "ToolMaintenanceLog" ADD COLUMN "businessId" TEXT;
UPDATE "ToolMaintenanceLog" SET "businessId" = 'default-business';
ALTER TABLE "ToolMaintenanceLog" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "ToolMaintenanceLog_businessId_idx" ON "ToolMaintenanceLog"("businessId");
ALTER TABLE "ToolMaintenanceLog" ADD CONSTRAINT "ToolMaintenanceLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- SupplyItem: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "SupplyItem" ADD COLUMN "businessId" TEXT;
UPDATE "SupplyItem" SET "businessId" = 'default-business';
ALTER TABLE "SupplyItem" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "SupplyItem_businessId_idx" ON "SupplyItem"("businessId");
ALTER TABLE "SupplyItem" ADD CONSTRAINT "SupplyItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- SupplyIssue: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "SupplyIssue" ADD COLUMN "businessId" TEXT;
UPDATE "SupplyIssue" SET "businessId" = 'default-business';
ALTER TABLE "SupplyIssue" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "SupplyIssue_businessId_idx" ON "SupplyIssue"("businessId");
ALTER TABLE "SupplyIssue" ADD CONSTRAINT "SupplyIssue_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OrderStatusHistory: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "OrderStatusHistory" ADD COLUMN "businessId" TEXT;
UPDATE "OrderStatusHistory" SET "businessId" = 'default-business';
ALTER TABLE "OrderStatusHistory" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "OrderStatusHistory_businessId_idx" ON "OrderStatusHistory"("businessId");
ALTER TABLE "OrderStatusHistory" ADD CONSTRAINT "OrderStatusHistory_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OrderDeadlineChange: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "OrderDeadlineChange" ADD COLUMN "businessId" TEXT;
UPDATE "OrderDeadlineChange" SET "businessId" = 'default-business';
ALTER TABLE "OrderDeadlineChange" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "OrderDeadlineChange_businessId_idx" ON "OrderDeadlineChange"("businessId");
ALTER TABLE "OrderDeadlineChange" ADD CONSTRAINT "OrderDeadlineChange_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OrderDelay: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "OrderDelay" ADD COLUMN "businessId" TEXT;
UPDATE "OrderDelay" SET "businessId" = 'default-business';
ALTER TABLE "OrderDelay" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "OrderDelay_businessId_idx" ON "OrderDelay"("businessId");
ALTER TABLE "OrderDelay" ADD CONSTRAINT "OrderDelay_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OrderApproval: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "OrderApproval" ADD COLUMN "businessId" TEXT;
UPDATE "OrderApproval" SET "businessId" = 'default-business';
ALTER TABLE "OrderApproval" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "OrderApproval_businessId_idx" ON "OrderApproval"("businessId");
ALTER TABLE "OrderApproval" ADD CONSTRAINT "OrderApproval_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OrderComment: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "OrderComment" ADD COLUMN "businessId" TEXT;
UPDATE "OrderComment" SET "businessId" = 'default-business';
ALTER TABLE "OrderComment" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "OrderComment_businessId_idx" ON "OrderComment"("businessId");
ALTER TABLE "OrderComment" ADD CONSTRAINT "OrderComment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OrderPrioritySettings: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "OrderPrioritySettings" ADD COLUMN "businessId" TEXT;
UPDATE "OrderPrioritySettings" SET "businessId" = 'default-business';
ALTER TABLE "OrderPrioritySettings" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "OrderPrioritySettings_businessId_idx" ON "OrderPrioritySettings"("businessId");
ALTER TABLE "OrderPrioritySettings" ADD CONSTRAINT "OrderPrioritySettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- NavSettings: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "NavSettings" ADD COLUMN "businessId" TEXT;
UPDATE "NavSettings" SET "businessId" = 'default-business';
ALTER TABLE "NavSettings" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "NavSettings_businessId_idx" ON "NavSettings"("businessId");
ALTER TABLE "NavSettings" ADD CONSTRAINT "NavSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- QRCode: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "QRCode" ADD COLUMN "businessId" TEXT;
UPDATE "QRCode" SET "businessId" = 'default-business';
ALTER TABLE "QRCode" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "QRCode_businessId_idx" ON "QRCode"("businessId");
ALTER TABLE "QRCode" ADD CONSTRAINT "QRCode_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- QRScan: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "QRScan" ADD COLUMN "businessId" TEXT;
UPDATE "QRScan" SET "businessId" = 'default-business';
ALTER TABLE "QRScan" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "QRScan_businessId_idx" ON "QRScan"("businessId");
ALTER TABLE "QRScan" ADD CONSTRAINT "QRScan_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- WhatsAppInboundOrder: add businessId (nullable first, backfill, then enforce NOT NULL + FK)
ALTER TABLE "WhatsAppInboundOrder" ADD COLUMN "businessId" TEXT;
UPDATE "WhatsAppInboundOrder" SET "businessId" = 'default-business';
ALTER TABLE "WhatsAppInboundOrder" ALTER COLUMN "businessId" SET NOT NULL;
CREATE INDEX "WhatsAppInboundOrder_businessId_idx" ON "WhatsAppInboundOrder"("businessId");
ALTER TABLE "WhatsAppInboundOrder" ADD CONSTRAINT "WhatsAppInboundOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- InventoryAttributeOption's picklist uniqueness (gemstone type/clarity/cut/certification)
-- must be per-tenant, not global, or one business adding "Ruby" blocks every other business
-- from ever adding "Ruby" too.
DROP INDEX "InventoryAttributeOption_kind_name_key";
CREATE UNIQUE INDEX "InventoryAttributeOption_businessId_kind_name_key" ON "InventoryAttributeOption"("businessId", "kind", "name");
