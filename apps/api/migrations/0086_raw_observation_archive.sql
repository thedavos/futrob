-- Retention of raw provider observations (NFR-04, ADR-0007). Once an archive artifact holds a
-- payload and it has been read back and verified, the row keeps its identity and idempotency key,
-- points `storage_ref` at the artifact and drops the inline copy.
--
-- Expand only, and metadata only: `NOT VALID` skips the table scan, so the exclusive lock is
-- brief. 0087 validates the check and 0088 builds the index, each in its own transaction.

ALTER TABLE raw_provider_observations
  ALTER COLUMN payload_json DROP NOT NULL,
  ADD COLUMN ingestion_context JSONB NULL,
  ADD CONSTRAINT raw_provider_observations_payload_location_check
    CHECK (payload_json IS NOT NULL OR storage_ref <> 'inline') NOT VALID;

COMMENT ON COLUMN raw_provider_observations.storage_ref IS
  '`inline` while payload_json holds the payload; otherwise the key of the archive artifact.';
COMMENT ON COLUMN raw_provider_observations.ingestion_context IS
  'Query that returned the payload (club, platform, edition, match type), needed to interpret it again. NULL in rows older than the column.';
