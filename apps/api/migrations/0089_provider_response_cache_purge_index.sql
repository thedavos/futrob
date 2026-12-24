-- Serves the purge of provider responses in the order it deletes them. Entries whose first refresh
-- never stored a value have no `stale_until`; they sort first, as already expired.
CREATE INDEX CONCURRENTLY IF NOT EXISTS provider_response_cache_purge_index
  ON provider_response_cache ((COALESCE(stale_until, '-infinity'::timestamptz)));
