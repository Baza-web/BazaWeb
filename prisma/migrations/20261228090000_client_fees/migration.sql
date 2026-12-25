-- What the group's clients pay the platform owner, and what has arrived (src/lib/clientMoney.ts). New tables only.
-- CreateTable
CREATE TABLE "ClientFee" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "what" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL,
    "every" TEXT NOT NULL,
    "firstDueOn" DATE NOT NULL,
    "endedOn" DATE,
    "createdByEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientFee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientFeePayment" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "feeId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "periods" INTEGER NOT NULL DEFAULT 1,
    "receivedOn" DATE NOT NULL,
    "method" TEXT NOT NULL,
    "note" TEXT,
    "recordedByEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelledByEmail" TEXT,
    "cancelReason" TEXT,

    CONSTRAINT "ClientFeePayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClientFee_clientId_idx" ON "ClientFee"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientFeePayment_number_key" ON "ClientFeePayment"("number");

-- CreateIndex
CREATE INDEX "ClientFeePayment_feeId_idx" ON "ClientFeePayment"("feeId");

-- CreateIndex
CREATE INDEX "ClientFeePayment_receivedOn_idx" ON "ClientFeePayment"("receivedOn");

-- AddForeignKey
ALTER TABLE "ClientFee" ADD CONSTRAINT "ClientFee_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "PlatformClient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientFeePayment" ADD CONSTRAINT "ClientFeePayment_feeId_fkey" FOREIGN KEY ("feeId") REFERENCES "ClientFee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

