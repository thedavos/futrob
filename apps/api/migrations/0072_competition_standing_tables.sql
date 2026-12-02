-- Standings split by stage and group (#359).
--
-- tables: every table of formula `points-gd-gf-v2`, one per league or Swiss stage and one per
--   group of a groups stage, each with its own positions. Knockout and playoffs results feed the
--   bracket and Team or player statistics, never a table.
-- rows: the single table of formula `points-gd-gf-v1`, which summed every official result of
--   the competition. A v1 snapshot is read as that one table until `standings:rebuild` (or any
--   new approval, void or sanction) stores it again as v2; v2 snapshots leave it empty.

ALTER TABLE competition_standing_snapshots
  ADD COLUMN IF NOT EXISTS tables JSONB NOT NULL DEFAULT '[]'::jsonb;
