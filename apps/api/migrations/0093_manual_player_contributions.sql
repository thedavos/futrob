-- ADR-0035 (#483): a player's statistics may come from a manual capture, which names the
-- player's profile and has no game account. The earlier check required the account of every
-- matched row, which also contradicted 0067: deleting an account clears the link and keeps the
-- contribution. The constant default does not rewrite the table and the checks start NOT VALID,
-- so nothing is scanned under this exclusive lock; 0094 validates them.
ALTER TABLE player_match_contributions
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'provider',
  DROP CONSTRAINT IF EXISTS player_match_contributions_check,
  ADD CONSTRAINT player_match_contributions_source_check
    CHECK (source IN ('provider', 'manual')) NOT VALID,
  ADD CONSTRAINT player_match_contributions_correlation_check CHECK (
    CASE
      WHEN correlation_status = 'matched' THEN player_profile_id IS NOT NULL
      ELSE player_profile_id IS NULL AND game_account_id IS NULL
    END
  ) NOT VALID;
