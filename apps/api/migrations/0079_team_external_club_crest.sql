-- Provider-verified crest of a team's connected club (#399, ADR-0024).
-- crest_asset_id is only ever written by the server from EA /clubs/info
-- (customKit.crestAssetId), never from member input; null until verified, when EA
-- names none, and right after the team switches club. crest_checked_at is the last
-- lookup, cleared on every save, so the batch asks never-checked connections first and
-- retries those without a crest later.
ALTER TABLE team_external_club_connections
  ADD COLUMN IF NOT EXISTS crest_asset_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS crest_checked_at TIMESTAMPTZ NULL;

-- The id is interpolated into a CDN path; only decimal asset ids are stored.
ALTER TABLE team_external_club_connections
  DROP CONSTRAINT IF EXISTS team_external_club_connections_crest_asset_id_check;
ALTER TABLE team_external_club_connections
  ADD CONSTRAINT team_external_club_connections_crest_asset_id_check
  CHECK (crest_asset_id IS NULL OR crest_asset_id ~ '^[0-9]{1,20}$');

-- The batch reads connections never checked since their last save, or still without a
-- crest, oldest lookup first.
CREATE INDEX IF NOT EXISTS team_external_club_connections_crest_due_index
  ON team_external_club_connections (crest_checked_at NULLS FIRST, team_id)
  WHERE crest_checked_at IS NULL OR crest_asset_id IS NULL;
