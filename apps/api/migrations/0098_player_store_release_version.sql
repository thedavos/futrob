-- A restored purchase can appear while another checkout is waiting for RevenueCat.
-- Preserve release history even when no lease remains, independently of wall clocks.
ALTER TABLE billing_player_plus_preferences
  ADD COLUMN store_release_version INTEGER NOT NULL DEFAULT 0;
