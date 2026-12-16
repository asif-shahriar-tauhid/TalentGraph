-- Additive, reversible migration for BackgroundJob lease ownership, attempt fencing token,
-- heartbeat timestamp, and per-job idempotent quota-charge tracking.
--
-- Reversible rollback:
--   DROP INDEX IF EXISTS "BackgroundJob_type_status_leaseExpiresAt_idx";
--   ALTER TABLE "BackgroundJob"
--     DROP COLUMN IF EXISTS "quotaChargedAt",
--     DROP COLUMN IF EXISTS "heartbeatAt",
--     DROP COLUMN IF EXISTS "leaseExpiresAt",
--     DROP COLUMN IF EXISTS "attemptToken",
--     DROP COLUMN IF EXISTS "leaseOwner";

ALTER TABLE "BackgroundJob"
  ADD COLUMN IF NOT EXISTS "leaseOwner" TEXT,
  ADD COLUMN IF NOT EXISTS "attemptToken" TEXT,
  ADD COLUMN IF NOT EXISTS "leaseExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "heartbeatAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "quotaChargedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "BackgroundJob_type_status_leaseExpiresAt_idx"
  ON "BackgroundJob"("type", "status", "leaseExpiresAt");
