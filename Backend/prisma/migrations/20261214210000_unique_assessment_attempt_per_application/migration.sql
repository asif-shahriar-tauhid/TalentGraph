-- Deduplicate any pre-existing mock AssessmentAttempt rows per applicationId
-- Keep one winning attempt per applicationId (preferring REVIEWED > COMPLETED > STARTED, highest score, earliest start)
WITH ranked_attempts AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "applicationId"
      ORDER BY
        CASE "status"
          WHEN 'REVIEWED' THEN 1
          WHEN 'COMPLETED' THEN 2
          ELSE 3
        END ASC,
        "totalScore" DESC,
        "startedAt" ASC,
        "id" ASC
    ) AS rn
  FROM "AssessmentAttempt"
),
duplicate_attempts AS (
  SELECT "id"
  FROM ranked_attempts
  WHERE rn > 1
)
DELETE FROM "IntegrityFlag"
WHERE "attemptId" IN (SELECT "id" FROM duplicate_attempts);

WITH ranked_attempts AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "applicationId"
      ORDER BY
        CASE "status"
          WHEN 'REVIEWED' THEN 1
          WHEN 'COMPLETED' THEN 2
          ELSE 3
        END ASC,
        "totalScore" DESC,
        "startedAt" ASC,
        "id" ASC
    ) AS rn
  FROM "AssessmentAttempt"
),
duplicate_attempts AS (
  SELECT "id"
  FROM ranked_attempts
  WHERE rn > 1
)
DELETE FROM "AssessmentAnswer"
WHERE "attemptId" IN (SELECT "id" FROM duplicate_attempts);

WITH ranked_attempts AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "applicationId"
      ORDER BY
        CASE "status"
          WHEN 'REVIEWED' THEN 1
          WHEN 'COMPLETED' THEN 2
          ELSE 3
        END ASC,
        "totalScore" DESC,
        "startedAt" ASC,
        "id" ASC
    ) AS rn
  FROM "AssessmentAttempt"
),
duplicate_attempts AS (
  SELECT "id"
  FROM ranked_attempts
  WHERE rn > 1
)
DELETE FROM "AssessmentSnapshot"
WHERE "attemptId" IN (SELECT "id" FROM duplicate_attempts);

WITH ranked_attempts AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "applicationId"
      ORDER BY
        CASE "status"
          WHEN 'REVIEWED' THEN 1
          WHEN 'COMPLETED' THEN 2
          ELSE 3
        END ASC,
        "totalScore" DESC,
        "startedAt" ASC,
        "id" ASC
    ) AS rn
  FROM "AssessmentAttempt"
),
duplicate_attempts AS (
  SELECT "id"
  FROM ranked_attempts
  WHERE rn > 1
)
DELETE FROM "AssessmentAudioSnapshot"
WHERE "attemptId" IN (SELECT "id" FROM duplicate_attempts);

WITH ranked_attempts AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "applicationId"
      ORDER BY
        CASE "status"
          WHEN 'REVIEWED' THEN 1
          WHEN 'COMPLETED' THEN 2
          ELSE 3
        END ASC,
        "totalScore" DESC,
        "startedAt" ASC,
        "id" ASC
    ) AS rn
  FROM "AssessmentAttempt"
),
duplicate_attempts AS (
  SELECT "id"
  FROM ranked_attempts
  WHERE rn > 1
)
DELETE FROM "AssessmentAttempt"
WHERE "id" IN (SELECT "id" FROM duplicate_attempts);

-- DropIndex
DROP INDEX IF EXISTS "AssessmentAttempt_applicationId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentAttempt_applicationId_key" ON "AssessmentAttempt"("applicationId");
