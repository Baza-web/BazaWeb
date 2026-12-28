CREATE TABLE "ShopifyCommerceOrder" (
 "id" TEXT NOT NULL,
 "businessId" TEXT NOT NULL,
 "brandId" TEXT NOT NULL,
 "shopDomain" TEXT NOT NULL,
 "externalOrderId" TEXT NOT NULL,
 "orderNumber" TEXT,
 "customerExternalId" TEXT,
 "customerEmail" TEXT,
 "customerName" TEXT,
 "currency" TEXT NOT NULL,
 "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
 "discountTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
 "taxTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
 "shippingTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
 "grossTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
 "refundTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
 "netTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
 "financialStatus" TEXT,
 "fulfillmentStatus" TEXT,
 "cancelledAt" TIMESTAMP(3),
 "processedAt" TIMESTAMP(3),
 "sourceName" TEXT,
 "rawPayload" JSONB NOT NULL,
 "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "ShopifyCommerceOrder_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ShopifyWebhookEvent" (
 "id" TEXT NOT NULL,
 "businessId" TEXT NOT NULL,
 "shopDomain" TEXT NOT NULL,
 "webhookId" TEXT NOT NULL,
 "topic" TEXT NOT NULL,
 "externalResourceId" TEXT,
 "status" TEXT NOT NULL DEFAULT 'RECEIVED',
 "errorMessage" TEXT,
 "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "processedAt" TIMESTAMP(3),
 CONSTRAINT "ShopifyWebhookEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ShopifyCommerceOrder_businessId_shopDomain_externalOrderId_key" ON "ShopifyCommerceOrder"("businessId","shopDomain","externalOrderId");
CREATE INDEX "ShopifyCommerceOrder_businessId_brandId_processedAt_idx" ON "ShopifyCommerceOrder"("businessId","brandId","processedAt");
CREATE INDEX "ShopifyCommerceOrder_businessId_financialStatus_fulfillmentStatus_idx" ON "ShopifyCommerceOrder"("businessId","financialStatus","fulfillmentStatus");
CREATE UNIQUE INDEX "ShopifyWebhookEvent_businessId_shopDomain_webhookId_key" ON "ShopifyWebhookEvent"("businessId","shopDomain","webhookId");
CREATE INDEX "ShopifyWebhookEvent_businessId_status_receivedAt_idx" ON "ShopifyWebhookEvent"("businessId","status","receivedAt");
ALTER TABLE "ShopifyCommerceOrder" ADD CONSTRAINT "ShopifyCommerceOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShopifyCommerceOrder" ADD CONSTRAINT "ShopifyCommerceOrder_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShopifyWebhookEvent" ADD CONSTRAINT "ShopifyWebhookEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ShopifyCommerceRefund" (
 "id" TEXT NOT NULL,
 "businessId" TEXT NOT NULL,
 "orderId" TEXT NOT NULL,
 "shopDomain" TEXT NOT NULL,
 "externalRefundId" TEXT NOT NULL,
 "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
 "currency" TEXT NOT NULL,
 "rawPayload" JSONB NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ShopifyCommerceRefund_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ShopifyCommerceRefund_businessId_shopDomain_externalRefundId_key" ON "ShopifyCommerceRefund"("businessId","shopDomain","externalRefundId");
CREATE INDEX "ShopifyCommerceRefund_businessId_orderId_idx" ON "ShopifyCommerceRefund"("businessId","orderId");
ALTER TABLE "ShopifyCommerceRefund" ADD CONSTRAINT "ShopifyCommerceRefund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ShopifyCommerceOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
