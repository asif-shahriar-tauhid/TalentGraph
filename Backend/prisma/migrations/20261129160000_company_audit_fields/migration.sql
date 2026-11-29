-- AlterTable: Company logoPublicId and audit timestamps
ALTER TABLE "Company"
ADD COLUMN "logoPublicId" TEXT NOT NULL DEFAULT '',
ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "Company" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "Company_verificationStatus_updatedAt_idx" ON "Company"("verificationStatus", "updatedAt");
