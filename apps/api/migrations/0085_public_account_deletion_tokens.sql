-- Single-use expiring verification tokens for signed-out account deletion (ADR-0030 / LEGAL-01).
-- Only the SHA-256 hex digest of the token is stored; raw tokens are emailed directly and never persisted.

CREATE TABLE IF NOT EXISTS account_deletion_tokens (
  id TEXT PRIMARY KEY CHECK (id <> ''),
  actor_id TEXT NOT NULL REFERENCES actors (id) ON DELETE CASCADE,
  email TEXT NOT NULL CHECK (email = lower(email) AND email <> ''),
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  created_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > created_at),
  consumed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS account_deletion_tokens_actor_active_idx
  ON account_deletion_tokens (actor_id)
  WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS account_deletion_tokens_expires_active_idx
  ON account_deletion_tokens (expires_at)
  WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS actor_contact_profiles_email_lower_idx
  ON actor_contact_profiles (lower(email));

COMMENT ON TABLE account_deletion_tokens IS
  'Hashed one-time ownership verification tokens for signed-out account deletion requests (ADR-0030).';
