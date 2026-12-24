-- ADR-0035 (#483): each competition declares where its results come from. Existing competitions
-- keep syncing from EA. Constant defaults do not rewrite the table, and the checks start NOT VALID
-- so this file never scans it under an exclusive lock; 0091 validates them.
ALTER TABLE competitions
  ADD COLUMN IF NOT EXISTS result_source TEXT NOT NULL DEFAULT 'ea-clubs',
  ADD COLUMN IF NOT EXISTS manual_player_stats_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD CONSTRAINT competitions_result_source_check
    CHECK (result_source IN ('ea-clubs', 'manual')) NOT VALID,
  ADD CONSTRAINT competitions_manual_player_stats_check
    CHECK (result_source = 'manual' OR NOT manual_player_stats_enabled) NOT VALID;
