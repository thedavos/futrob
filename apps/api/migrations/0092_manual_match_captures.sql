-- ADR-0035 (#483): scores a captain or an operator types in for a competition whose
-- result_source is 'manual'. game-data owns them and never updates a row. They are candidates:
-- `encounter_candidates` references them as provider_key 'manual', and only an approval in
-- results changes standings, brackets or statistics. No player name is stored.
CREATE TABLE IF NOT EXISTS manual_match_captures (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  competition_id TEXT NOT NULL REFERENCES competitions (id) ON DELETE CASCADE,
  encounter_id TEXT NOT NULL,
  official_slot SMALLINT NOT NULL CHECK (official_slot IN (1, 2)),
  home_team_id TEXT NOT NULL,
  home_team_name TEXT NOT NULL,
  home_goals INTEGER NOT NULL CHECK (home_goals BETWEEN 0 AND 99),
  away_team_id TEXT NOT NULL,
  away_team_name TEXT NOT NULL,
  away_goals INTEGER NOT NULL CHECK (away_goals BETWEEN 0 AND 99),
  players JSONB NOT NULL CHECK (jsonb_typeof(players) = 'array'),
  game_edition TEXT NOT NULL,
  platform TEXT NOT NULL,
  mode TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  captured_by_actor_id TEXT NOT NULL REFERENCES actors (id) ON DELETE RESTRICT,
  captured_by_team_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  CHECK (home_team_id <> away_team_id)
);

CREATE INDEX IF NOT EXISTS manual_match_captures_encounter_index
  ON manual_match_captures (organization_id, encounter_id, created_at DESC);
