-- ADR-0007 and ADR-0026: stored provider observations and onboarding events are never rewritten.
-- On raw_provider_observations, the single verified archival transition from migration 0086
-- (inline -> archive artifact with payload_json cleared and all other columns untouched) is
-- allowed once; every other UPDATE is rejected. DELETE stays allowed for retention and demo reset.
CREATE FUNCTION reject_row_rewrite() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION reject_raw_observation_rewrite() RETURNS trigger AS $$
BEGIN
  -- Allow only the single archival transition (inline + payload_json -> payload_json = NULL)
  -- with every identity/metadata column untouched; the table CHECK constraint still forbids
  -- leaving storage_ref = 'inline' with payload_json = NULL.
  IF OLD.storage_ref = 'inline'
    AND OLD.payload_json IS NOT NULL
    AND NEW.payload_json IS NULL
    AND NEW.id = OLD.id
    AND NEW.provider_key = OLD.provider_key
    AND NEW.resource_type = OLD.resource_type
    AND NEW.external_resource_id = OLD.external_resource_id
    AND NEW.endpoint_key = OLD.endpoint_key
    AND NEW.payload_hash = OLD.payload_hash
    AND NEW.observed_at = OLD.observed_at
    AND NEW.http_status IS NOT DISTINCT FROM OLD.http_status
    AND NEW.schema_version = OLD.schema_version
    AND NEW.ingestion_context IS NOT DISTINCT FROM OLD.ingestion_context
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER raw_provider_observations_immutable
  BEFORE UPDATE ON raw_provider_observations
  FOR EACH ROW EXECUTE FUNCTION reject_raw_observation_rewrite();

CREATE TRIGGER actor_onboarding_events_immutable
  BEFORE UPDATE ON actor_onboarding_events
  FOR EACH ROW EXECUTE FUNCTION reject_row_rewrite();
