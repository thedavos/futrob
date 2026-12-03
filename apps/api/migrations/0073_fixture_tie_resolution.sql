-- Organizer tie decisions on advanced slots (#357, DEC-017). The decision itself lives on the
-- slot (fixture_encounters.home_slot/away_slot JSONB: `pendingTie` on a tied placeholder,
-- `tieBreak` on the chosen Team), so no new state table. The trail reuses the fixture audit,
-- which feeds the unified organization audit (ADR-0029); `action` tells a free edit from a
-- tie decision and keeps a request id from being replayed as the other command. Ties approved
-- before this change keep a bare placeholder until `npm run fixture-ties:backfill -w @futrob/api`
-- reconciles their competition and stores `pendingTie`.
ALTER TABLE fixture_encounter_audit
  ADD COLUMN IF NOT EXISTS action TEXT NOT NULL DEFAULT 'edit';

ALTER TABLE fixture_encounter_audit
  DROP CONSTRAINT IF EXISTS fixture_encounter_audit_action_check;
ALTER TABLE fixture_encounter_audit
  ADD CONSTRAINT fixture_encounter_audit_action_check
    CHECK (action IN ('edit', 'tie_resolved', 'tie_cleared'));
