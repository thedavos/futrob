-- Direct fixture reschedules feed the candidate recalculation handoff (#112, #360).
--
-- An organizer who moves an Encounter from the fixture has no negotiated request or proposal,
-- so the edit cannot be stored in schedule_change_applications. It gets its own append-only
-- record, committed in the edit's transaction with the new slot starts, and the same
-- per-consumer acknowledgements. The schedule change feed lists both sources.
--
-- No backfill: direct edits committed before this migration are not replayed.

CREATE TABLE IF NOT EXISTS fixture_encounter_reschedules (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  competition_id TEXT NOT NULL,
  fixture_plan_id TEXT NOT NULL,
  encounter_id TEXT NOT NULL,
  request_id TEXT NOT NULL CHECK (char_length(btrim(request_id)) > 0),
  applied_by_actor_id TEXT NOT NULL REFERENCES actors (id) ON DELETE RESTRICT,
  previous_start_at TIMESTAMPTZ NOT NULL,
  applied_start_at TIMESTAMPTZ NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL,
  CHECK (previous_start_at <> applied_start_at),
  -- One record per fixture edit request, like fixture_encounter_audit.
  UNIQUE (organization_id, competition_id, request_id),
  FOREIGN KEY (fixture_plan_id, organization_id, competition_id)
    REFERENCES fixture_plans (id, organization_id, competition_id) ON DELETE CASCADE,
  FOREIGN KEY (encounter_id, fixture_plan_id)
    REFERENCES fixture_encounters (id, fixture_plan_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS fixture_encounter_reschedules_handoff_index
  ON fixture_encounter_reschedules (applied_at, id);

DROP TRIGGER IF EXISTS fixture_encounter_reschedules_append_only ON fixture_encounter_reschedules;
CREATE TRIGGER fixture_encounter_reschedules_append_only
  BEFORE UPDATE OR DELETE ON fixture_encounter_reschedules
  FOR EACH ROW EXECUTE FUNCTION schedule_change_append_only();

CREATE TABLE IF NOT EXISTS fixture_encounter_reschedule_acknowledgements (
  consumer TEXT NOT NULL CHECK (consumer <> ''),
  reschedule_id TEXT NOT NULL REFERENCES fixture_encounter_reschedules (id) ON DELETE CASCADE,
  acknowledged_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (consumer, reschedule_id)
);

COMMENT ON TABLE fixture_encounter_reschedules IS
  'Append-only direct fixture reschedules, committed with the new slot starts. Part of the candidate recalculation handoff (#112) next to schedule_change_applications; rows are never updated.';
COMMENT ON TABLE fixture_encounter_reschedule_acknowledgements IS
  'Direct fixture reschedules each handoff consumer has handled. Rows without an acknowledgement for a consumer are pending for it.';
