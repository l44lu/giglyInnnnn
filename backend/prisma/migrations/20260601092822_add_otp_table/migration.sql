-- Guarded historical backfill migration for the Otp model originally introduced
-- in commit 4386a74 without a migration file.
-- Dynamic EXECUTE prevents PostgreSQL from resolving the legacy "Role" enum type
-- on already-migrated databases where 20260916071500_normalize_user_role_to_rbac
-- has already dropped TYPE "Role".
DO $$
BEGIN
  IF to_regclass('public."Otp"') IS NULL THEN
    EXECUTE '
      CREATE TABLE "Otp" (
        "id" TEXT NOT NULL,
        "email" TEXT NOT NULL,
        "otp" TEXT NOT NULL,
        "firstName" TEXT NOT NULL,
        "lastName" TEXT NOT NULL,
        "passwordHash" TEXT NOT NULL,
        "role" "Role" NOT NULL DEFAULT ''WORKER'',
        "expiresAt" TIMESTAMP(3) NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

        CONSTRAINT "Otp_pkey" PRIMARY KEY ("id")
      )
    ';
    EXECUTE 'CREATE UNIQUE INDEX "Otp_email_key" ON "Otp"("email")';
  END IF;
END
$$;
