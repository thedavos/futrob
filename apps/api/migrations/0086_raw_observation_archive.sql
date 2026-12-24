-- Retention of raw provider observations (NFR-04, ADR-0007). Once an archive artifact holds a
-- payload and it has been read back and verified, the row keeps its identity and idempotency key,
-- points `storage_ref` at the artifact and drops the inline copy.
--
-- Expand only: existing rows already satisfy the check, and code that always writes
-- `payload_json` keeps working.

ALTER TABLE raw_provider_observations
  ALTER COLUMN payload_json DROP NOT NULL,
  ADD CONSTRAINT raw_provider_observations_payload_location_check
    CHECK (payload_json IS NOT NULL OR storage_ref <> 'inline');

-- Serves the archive job: oldest inline payloads first. Archived rows leave the index.
CREATE INDEX IF NOT EXISTS raw_provider_observations_inline_index
  ON raw_provider_observations (observed_at, id)
  WHERE payload_json IS NOT NULL;

COMMENT ON COLUMN raw_provider_observations.storage_ref IS
  '`inline` while payload_json holds the payload; otherwise the key of the archive artifact.';
