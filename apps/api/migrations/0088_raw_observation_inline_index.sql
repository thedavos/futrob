-- Serves the archive job: oldest inline payloads first. Archived rows leave the index.
-- A concurrent index must be the only statement of its file; see migration-runner.ts.
CREATE INDEX CONCURRENTLY IF NOT EXISTS raw_provider_observations_inline_index
  ON raw_provider_observations (observed_at, id)
  WHERE payload_json IS NOT NULL;
