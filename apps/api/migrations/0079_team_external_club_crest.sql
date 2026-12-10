-- Provider-verified crest of a team's connected club (#399, ADR-0024).
-- crest_asset_id is only ever written by the server from EA /clubs/info
-- (customKit.crestAssetId), never from member input; null until verified, when EA
-- names none, and right after the team switches club.
-- Every save of the connection is a new crest_revision with crest_pending set: the
-- batch asks the provider for that save, and only an answer for the same revision
-- clears it. crest_checked_at is the last lookup, cleared on every save, so the batch
-- asks never-checked connections first and retries failures or missing crests later.
ALTER TABLE team_external_club_connections
  ADD COLUMN IF NOT EXISTS crest_asset_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS crest_checked_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS crest_revision INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS crest_pending BOOLEAN NOT NULL DEFAULT TRUE;

-- The id is interpolated into a CDN path; only decimal asset ids are stored.
ALTER TABLE team_external_club_connections
  DROP CONSTRAINT IF EXISTS team_external_club_connections_crest_asset_id_check;
ALTER TABLE team_external_club_connections
  ADD CONSTRAINT team_external_club_connections_crest_asset_id_check
  CHECK (crest_asset_id IS NULL OR crest_asset_id ~ '^[0-9]{1,20}$');

-- The batch reads connections with a lookup pending or still without a crest, oldest
-- lookup first.
CREATE INDEX IF NOT EXISTS team_external_club_connections_crest_due_index
  ON team_external_club_connections (crest_checked_at NULLS FIRST, team_id)
  WHERE crest_pending OR crest_asset_id IS NULL;
