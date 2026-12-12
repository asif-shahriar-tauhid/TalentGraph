-- AlterTable
ALTER TABLE "IntegrityFlag" ADD COLUMN     "flaggedByRecruiterId" TEXT,
ADD COLUMN     "snapshotId" TEXT;

-- CreateIndex
CREATE INDEX "IntegrityFlag_snapshotId_idx" ON "IntegrityFlag"("snapshotId");

-- AddForeignKey
ALTER TABLE "IntegrityFlag" ADD CONSTRAINT "IntegrityFlag_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "AssessmentSnapshot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrityFlag" ADD CONSTRAINT "IntegrityFlag_flaggedByRecruiterId_fkey" FOREIGN KEY ("flaggedByRecruiterId") REFERENCES "RecruiterProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
