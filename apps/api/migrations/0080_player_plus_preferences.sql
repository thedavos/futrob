-- Consent is independent from personal billing. Never store eligibility here.
CREATE TABLE billing_player_plus_preferences (
  actor_id TEXT PRIMARY KEY REFERENCES actors(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
