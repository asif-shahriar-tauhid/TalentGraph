-- AlterTable
ALTER TABLE "CandidateSkill" ADD COLUMN     "dossier" JSONB,
ADD COLUMN     "isFallbackScored" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN     "rubricVersion" TEXT,
ADD COLUMN     "scoredByModel" TEXT;

-- AlterTable
ALTER TABLE "GitHubRepo" ADD COLUMN     "digestRubricVersion" TEXT,
ADD COLUMN     "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN     "repoDigest" JSONB;

-- CreateTable
CREATE TABLE "CandidateComparison" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "candidateAId" TEXT NOT NULL,
    "candidateBId" TEXT NOT NULL,
    "jobWeightsHash" TEXT NOT NULL,
    "syncVersionA" TEXT NOT NULL,
    "syncVersionB" TEXT NOT NULL,
    "rubricVersion" TEXT NOT NULL DEFAULT 'v2',
    "provider" TEXT NOT NULL,
    "modelUsed" TEXT NOT NULL,
    "verdict" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CandidateComparison_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CandidateComparison_jobId_candidateAId_candidateBId_idx" ON "CandidateComparison"("jobId", "candidateAId", "candidateBId");

-- CreateIndex
CREATE UNIQUE INDEX "CandidateComparison_jobId_candidateAId_candidateBId_jobWeig_key" ON "CandidateComparison"("jobId", "candidateAId", "candidateBId", "jobWeightsHash", "syncVersionA", "syncVersionB", "rubricVersion");

-- AddForeignKey
ALTER TABLE "CandidateComparison" ADD CONSTRAINT "CandidateComparison_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateComparison" ADD CONSTRAINT "CandidateComparison_candidateAId_fkey" FOREIGN KEY ("candidateAId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateComparison" ADD CONSTRAINT "CandidateComparison_candidateBId_fkey" FOREIGN KEY ("candidateBId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
