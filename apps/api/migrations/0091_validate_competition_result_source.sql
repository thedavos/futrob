-- Scans the table under SHARE UPDATE EXCLUSIVE, which lets organizers keep writing.
ALTER TABLE competitions
  VALIDATE CONSTRAINT competitions_result_source_check,
  VALIDATE CONSTRAINT competitions_manual_player_stats_check;
