-- Hardening migration: Job.status enum, assessment tenant isolation, pricing tiers,
-- bounded pgvector column, CV public id, GitHub repo uniqueness and FK indexes.

-- AlterEnum (new values are not used inside this migration)
ALTER TYPE "SubscriptionTier" ADD VALUE IF NOT EXISTS 'STARTER';
ALTER TYPE "SubscriptionTier" ADD VALUE IF NOT EXISTS 'GROWTH';
ALTER TYPE "SubscriptionTier" ADD VALUE IF NOT EXISTS 'PAY_PER_JOB';

-- AlterTable: CandidateProfile.cvPublicId
ALTER TABLE "CandidateProfile" ADD COLUMN "cvPublicId" TEXT NOT NULL DEFAULT '';

-- AlterTable: Job.status TEXT -> JobStatus enum (keep existing data, unknown values become DRAFT)
ALTER TABLE "Job" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Job" ALTER COLUMN "status" TYPE "JobStatus" USING (
  CASE
    WHEN "status" IN ('DRAFT', 'PENDING_VERIFICATION', 'ACTIVE', 'CLOSED', 'ARCHIVED')
      THEN "status"::"JobStatus"
    ELSE 'DRAFT'::"JobStatus"
  END
);
ALTER TABLE "Job" ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- AlterTable: AssessmentTemplate tenant ownership (cannot be backfilled automatically)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "AssessmentTemplate") THEN
    RAISE EXCEPTION 'AssessmentTemplate has existing rows: backfill companyId/createdById manually before applying this migration';
  END IF;
END $$;
ALTER TABLE "AssessmentTemplate" ADD COLUMN "companyId" TEXT NOT NULL,
ADD COLUMN "createdById" TEXT NOT NULL;

-- GitHubRepo: canonicalise URLs (lower-case), drop duplicates, then enforce uniqueness
UPDATE "GitHubRepo" SET "repoUrl" = lower(regexp_replace("repoUrl", '/+$', ''));
DELETE FROM "GitHubRepo" a
USING "GitHubRepo" b
WHERE a."candidateId" = b."candidateId"
  AND a."repoUrl" = b."repoUrl"
  AND (
    (b."isSelected" AND NOT a."isSelected")
    OR (a."isSelected" = b."isSelected" AND a."id" > b."id")
  );
CREATE UNIQUE INDEX "GitHubRepo_candidateId_repoUrl_key" ON "GitHubRepo"("candidateId", "repoUrl");

-- Evidence.embedding: bounded dimensions (Gemini text-embedding-004 = 768).
-- The HNSW cosine index is intentionally NOT created here: Prisma cannot express it, so it would
-- make `prisma migrate diff` (CI drift check) fail. Add it with the GraphRAG module (Module 7).
ALTER TABLE "Evidence" ALTER COLUMN "embedding" TYPE vector(768);

-- CreateIndex
CREATE INDEX "RecruiterProfile_companyId_idx" ON "RecruiterProfile"("companyId");
CREATE INDEX "Evidence_candidateSkillId_idx" ON "Evidence"("candidateSkillId");
CREATE INDEX "Job_companyId_status_idx" ON "Job"("companyId", "status");
CREATE INDEX "Job_recruiterId_idx" ON "Job"("recruiterId");
CREATE INDEX "Job_status_createdAt_idx" ON "Job"("status", "createdAt");
CREATE INDEX "JobSkillRequirement_skillId_idx" ON "JobSkillRequirement"("skillId");
CREATE INDEX "Application_candidateId_idx" ON "Application"("candidateId");
CREATE INDEX "Application_jobId_matchScore_idx" ON "Application"("jobId", "matchScore");
CREATE INDEX "AssessmentTemplate_companyId_idx" ON "AssessmentTemplate"("companyId");
CREATE INDEX "Question_templateId_idx" ON "Question"("templateId");
CREATE INDEX "AssessmentAttempt_applicationId_idx" ON "AssessmentAttempt"("applicationId");
CREATE INDEX "AssessmentAnswer_attemptId_idx" ON "AssessmentAnswer"("attemptId");
CREATE INDEX "AssessmentSnapshot_attemptId_idx" ON "AssessmentSnapshot"("attemptId");
CREATE INDEX "AssessmentAudioSnapshot_attemptId_idx" ON "AssessmentAudioSnapshot"("attemptId");
CREATE INDEX "IntegrityFlag_attemptId_idx" ON "IntegrityFlag"("attemptId");
CREATE INDEX "Subscription_companyId_idx" ON "Subscription"("companyId");
CREATE INDEX "Subscription_candidateId_idx" ON "Subscription"("candidateId");
CREATE INDEX "Transaction_companyId_idx" ON "Transaction"("companyId");
CREATE INDEX "Transaction_candidateId_idx" ON "Transaction"("candidateId");
CREATE INDEX "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt");
CREATE INDEX "BackgroundJob_type_correlationId_status_idx" ON "BackgroundJob"("type", "correlationId", "status");
CREATE INDEX "BackgroundJob_status_createdAt_idx" ON "BackgroundJob"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "AssessmentTemplate" ADD CONSTRAINT "AssessmentTemplate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AssessmentTemplate" ADD CONSTRAINT "AssessmentTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "RecruiterProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
