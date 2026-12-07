-- Activity feed (#367): the selection review an operator must decide, the official result, EA
-- candidates ready to select and the upcoming match. Only the closed vocabularies widen; every
-- new fact is about an Encounter, so resources reuse 'encounter'. No backfill: these facts
-- are recorded from now on.

ALTER TABLE activity_entries DROP CONSTRAINT IF EXISTS activity_entries_kind_check;
ALTER TABLE activity_entries ADD CONSTRAINT activity_entries_kind_check CHECK (
  kind IN (
    'match_dispute', 'selection_confirmation', 'roster_invitation', 'competition_published',
    'entry_invitation', 'schedule_change', 'organizer_decision', 'competition_entry',
    'selection_review', 'official_result', 'ea_candidates', 'upcoming_match'
  )
);

ALTER TABLE activity_entries DROP CONSTRAINT IF EXISTS activity_entries_source_name_check;
ALTER TABLE activity_entries ADD CONSTRAINT activity_entries_source_name_check CHECK (
  source_name IN (
    'match_dispute', 'proposal', 'roster_invitation', 'competition', 'entry_invitation',
    'schedule_change_proposal', 'schedule_change_escalation', 'organizer_decision',
    'competition_entry', 'selection_review', 'official_result', 'ea_candidates', 'upcoming_match'
  )
);

-- The upcoming match reminder reads every organization's starts in the next window each minute.
CREATE INDEX IF NOT EXISTS encounter_schedule_snapshots_start_index
  ON encounter_schedule_snapshots (scheduled_start_at);
CREATE INDEX IF NOT EXISTS official_matches_start_index
  ON official_matches (scheduled_start_at);

-- EA candidate associations both Teams were already told of (#367): a later sync tells them only
-- of the ones they have not heard of, whatever else joined or left the candidate set.
CREATE TABLE IF NOT EXISTS ea_candidate_announcements (
  organization_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  encounter_id TEXT NOT NULL,
  association_id TEXT NOT NULL,
  announced_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (organization_id, encounter_id, association_id)
);
