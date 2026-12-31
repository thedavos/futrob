-- Closing the notices of an Encounter looks them up by resource, once per Encounter of a round.
CREATE INDEX IF NOT EXISTS activity_entries_open_resource_index
  ON activity_entries (organization_id, kind, resource_type, resource_id)
  WHERE status = 'open';
