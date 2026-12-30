-- Short-lived native checkout lease, serialized with web orders by billing-actor.
ALTER TABLE billing_player_plus_preferences
  ADD COLUMN store_checkout_id TEXT,
  ADD COLUMN store_checkout_until TIMESTAMPTZ;
