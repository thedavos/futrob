-- Durable progress for account deletion (ADR-0030).
--
-- deletion_sessions_revoked_at: apps/auth confirmed the request's session revocation. Until it
--   is set, the job retries the revocation and holds the deletion back.
-- deletion_erasure_started_at: the point of no return. The job persists it under the row lock
--   before erasing auth-owned credentials; a cancel no longer matches afterwards, and a failed
--   run resumes the erasure instead of leaving an active actor without credentials.

ALTER TABLE actors
  ADD COLUMN IF NOT EXISTS deletion_sessions_revoked_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS deletion_erasure_started_at TIMESTAMPTZ NULL;

-- Schedules that exist before this migration revoked their sessions synchronously.
UPDATE actors
SET deletion_sessions_revoked_at = deletion_requested_at
WHERE deletion_requested_at IS NOT NULL AND deletion_sessions_revoked_at IS NULL;

ALTER TABLE actors
  ADD CONSTRAINT actors_deletion_sessions_revoked_was_scheduled CHECK (
    deletion_sessions_revoked_at IS NULL OR deletion_requested_at IS NOT NULL
  ),
  ADD CONSTRAINT actors_deletion_erasure_was_scheduled CHECK (
    deletion_erasure_started_at IS NULL OR deletion_scheduled_for IS NOT NULL
  );
