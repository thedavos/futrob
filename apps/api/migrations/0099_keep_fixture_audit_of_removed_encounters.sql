-- Unpairing a Swiss round (ADR-0027) deletes its encounters, and the cascade took with them who
-- edited each one and why. The organization audit (ADR-0029) keeps that history: the row stays
-- with its encounter id as plain text, scoped by the fixture plan it still references.
ALTER TABLE fixture_encounter_audit
  DROP CONSTRAINT IF EXISTS fixture_encounter_audit_encounter_id_fixture_plan_id_fkey;
