-- Scans the table under SHARE UPDATE EXCLUSIVE, which lets projections keep writing.
ALTER TABLE player_match_contributions
  VALIDATE CONSTRAINT player_match_contributions_source_check,
  VALIDATE CONSTRAINT player_match_contributions_correlation_check;
