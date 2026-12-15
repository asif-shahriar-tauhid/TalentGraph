/*
  Warnings:

  - A unique constraint covering the columns `[attemptId,questionId]` on the table `AssessmentAnswer` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "AssessmentAttempt" ADD COLUMN     "isScorePublished" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "scorePublishedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "AssessmentAudioSnapshot" ADD COLUMN     "elapsedSecs" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "durationSecs" SET DEFAULT 30,
ALTER COLUMN "decibelLevel" SET DEFAULT 0,
ALTER COLUMN "detectedVoiceCount" SET DEFAULT 0,
ALTER COLUMN "transcription" SET DEFAULT '',
ALTER COLUMN "timestamp" SET DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "AssessmentSnapshot" ADD COLUMN     "elapsedSecs" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "timestamp" SET DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentAnswer_attemptId_questionId_key" ON "AssessmentAnswer"("attemptId", "questionId");
