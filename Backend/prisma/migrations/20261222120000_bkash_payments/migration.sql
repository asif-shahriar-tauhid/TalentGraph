-- Evolve PaymentStatus enum cleanly in one transaction (avoid 55P04 when referenced by partial indexes)
CREATE TYPE "PaymentStatus_new" AS ENUM ('UNPAID', 'PENDING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REFUNDED');

ALTER TABLE "Transaction" ALTER COLUMN "status" TYPE "PaymentStatus_new"
  USING (CASE WHEN "status"::text = 'SUCCESS' THEN 'COMPLETED' ELSE "status"::text END)::"PaymentStatus_new";

DROP TYPE "PaymentStatus";
ALTER TYPE "PaymentStatus_new" RENAME TO "PaymentStatus";

ALTER TABLE "Transaction" ALTER COLUMN "status" SET DEFAULT 'UNPAID';

-- CreateEnum
CREATE TYPE "PaymentClientType" AS ENUM ('WEB', 'MOBILE');

-- AlterTable Subscription
ALTER TABLE "Subscription"
  ALTER COLUMN "gatewaySubscriptionId" DROP NOT NULL,
  ADD COLUMN "jobSlotCreditsRemaining" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "Subscription_companyId_status_idx" ON "Subscription"("companyId", "status");
CREATE INDEX "Subscription_candidateId_status_idx" ON "Subscription"("candidateId", "status");

-- AlterTable Transaction
ALTER TABLE "Transaction"
  ALTER COLUMN "amount" TYPE DECIMAL(10, 2) USING "amount"::DECIMAL(10, 2),
  ALTER COLUMN "currency" SET DEFAULT 'BDT',
  ALTER COLUMN "gatewayTransactionId" DROP NOT NULL,
  ADD COLUMN "subscriptionId" TEXT,
  ADD COLUMN "initiatedByUserId" TEXT,
  ADD COLUMN "planCode" TEXT NOT NULL DEFAULT 'LEGACY',
  ADD COLUMN "targetTier" "SubscriptionTier" NOT NULL DEFAULT 'FREE',
  ADD COLUMN "merchantInvoiceNumber" TEXT,
  ADD COLUMN "gatewayPaymentId" TEXT,
  ADD COLUMN "checkoutUrl" TEXT,
  ADD COLUMN "clientType" "PaymentClientType" NOT NULL DEFAULT 'WEB',
  ADD COLUMN "returnOrigin" TEXT,
  ADD COLUMN "payerReference" TEXT,
  ADD COLUMN "gatewayResponse" JSONB,
  ADD COLUMN "invoiceUrl" TEXT,
  ADD COLUMN "invoicePublicId" TEXT,
  ADD COLUMN "refundTrxId" TEXT,
  ADD COLUMN "refundAmount" DECIMAL(10, 2),
  ADD COLUMN "refundReason" TEXT,
  ADD COLUMN "refundedAt" TIMESTAMP(3),
  ADD COLUMN "refundedByUserId" TEXT,
  ADD COLUMN "expiresAt" TIMESTAMP(3),
  ADD COLUMN "initiatedAt" TIMESTAMP(3),
  ADD COLUMN "completedAt" TIMESTAMP(3),
  ADD COLUMN "failedAt" TIMESTAMP(3),
  ADD COLUMN "cancelledAt" TIMESTAMP(3),
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "Transaction"
SET "merchantInvoiceNumber" = 'LEGACY-' || "id"
WHERE "merchantInvoiceNumber" IS NULL;

ALTER TABLE "Transaction"
  ALTER COLUMN "merchantInvoiceNumber" SET NOT NULL,
  ALTER COLUMN "planCode" DROP DEFAULT,
  ALTER COLUMN "targetTier" DROP DEFAULT,
  ALTER COLUMN "updatedAt" DROP DEFAULT;

CREATE UNIQUE INDEX "Transaction_merchantInvoiceNumber_key" ON "Transaction"("merchantInvoiceNumber");
CREATE UNIQUE INDEX "Transaction_gatewayPaymentId_key" ON "Transaction"("gatewayPaymentId");

CREATE INDEX "Transaction_candidateId_status_createdAt_idx" ON "Transaction"("candidateId", "status", "createdAt");
CREATE INDEX "Transaction_companyId_status_createdAt_idx" ON "Transaction"("companyId", "status", "createdAt");
CREATE INDEX "Transaction_status_createdAt_idx" ON "Transaction"("status", "createdAt");

ALTER TABLE "Transaction"
  ADD CONSTRAINT "Transaction_subscriptionId_fkey"
  FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Partial unique indexes guaranteeing at most one active (UNPAID/PENDING) checkout per payer
CREATE UNIQUE INDEX "uq_active_candidate_transaction"
  ON "Transaction"("candidateId")
  WHERE "candidateId" IS NOT NULL AND "status" IN ('UNPAID', 'PENDING');

CREATE UNIQUE INDEX "uq_active_company_transaction"
  ON "Transaction"("companyId")
  WHERE "companyId" IS NOT NULL AND "status" IN ('UNPAID', 'PENDING');
