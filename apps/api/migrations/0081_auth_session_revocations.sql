-- Revocation feed for the short positive session caches of web and API (#407, ADR-0036).
-- apps/auth owns the table; nothing else writes it. Every way a session stops being valid
-- before its expiry deletes or shortens its auth_sessions row (sign-out, revoke-session(s),
-- password reset, account erasure through the user cascade, internal revoke-all), so the
-- triggers below record it in the same transaction: no code path can revoke a session without
-- leaving a row here. Caches read rows newer than their last sync through
-- GET /internal/sessions/revocations and drop the user's cached sessions.
--
-- user_id is the Better Auth user (not an ActorId), kept after the user is deleted, so it has
-- no foreign key. revoked_at is clock_timestamp() at the delete, not the transaction start, and
-- readers re-read a margin before their cursor to cover transactions that commit later.
CREATE TABLE IF NOT EXISTS auth_session_revocations (
  seq BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS auth_session_revocations_revoked_at_index
  ON auth_session_revocations (revoked_at);

CREATE OR REPLACE FUNCTION record_auth_session_revocation() RETURNS trigger AS $$
BEGIN
  INSERT INTO auth_session_revocations (user_id) VALUES (OLD.user_id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS auth_sessions_record_revocation_on_delete ON auth_sessions;
CREATE TRIGGER auth_sessions_record_revocation_on_delete
  AFTER DELETE ON auth_sessions
  FOR EACH ROW EXECUTE FUNCTION record_auth_session_revocation();

-- Sliding refresh only extends expires_at; a new token, another user or a shorter life is a
-- revocation of what a cache may hold.
DROP TRIGGER IF EXISTS auth_sessions_record_revocation_on_update ON auth_sessions;
CREATE TRIGGER auth_sessions_record_revocation_on_update
  AFTER UPDATE OF token, user_id, expires_at ON auth_sessions
  FOR EACH ROW
  WHEN (
    NEW.token IS DISTINCT FROM OLD.token
    OR NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.expires_at < OLD.expires_at
  )
  EXECUTE FUNCTION record_auth_session_revocation();

-- A cached session also carries the user's display name; a rename must reach every cache too.
CREATE OR REPLACE FUNCTION record_auth_user_session_change() RETURNS trigger AS $$
BEGIN
  INSERT INTO auth_session_revocations (user_id) VALUES (NEW.id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS auth_users_record_session_change_on_rename ON auth_users;
CREATE TRIGGER auth_users_record_session_change_on_rename
  AFTER UPDATE OF name ON auth_users
  FOR EACH ROW
  WHEN (NEW.name IS DISTINCT FROM OLD.name)
  EXECUTE FUNCTION record_auth_user_session_change();
