-- ADR-0007 and ADR-0026: a stored provider observation and an onboarding event are never
-- rewritten. DELETE stays allowed on purpose: the retention of both tables is still open, and the
-- demo reset removes its own rows.
CREATE FUNCTION reject_row_rewrite() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER raw_provider_observations_immutable
  BEFORE UPDATE ON raw_provider_observations
  FOR EACH ROW EXECUTE FUNCTION reject_row_rewrite();

CREATE TRIGGER actor_onboarding_events_immutable
  BEFORE UPDATE ON actor_onboarding_events
  FOR EACH ROW EXECUTE FUNCTION reject_row_rewrite();
