-- Only allocated when the player opens the native store. A credential is never stored here.
ALTER TABLE billing_player_plus_preferences ADD COLUMN store_customer_id UUID UNIQUE;
