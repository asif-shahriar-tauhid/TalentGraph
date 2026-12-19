-- Additive, reversible migration for User.googleId (recruiter web Google OAuth).
--
-- Reversible rollback:
--   DROP INDEX IF EXISTS "User_googleId_key";
--   ALTER TABLE "User" DROP COLUMN IF EXISTS "googleId";

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "googleId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "User_googleId_key"
  ON "User"("googleId");
