-- Put all four cursor fields on the same row so even a whole fixture kicking
-- off at once can be read in index order. Keep existing writers compatible.
ALTER TABLE fixture_encounters
  ADD COLUMN stage_order INTEGER,
  ADD COLUMN round_number INTEGER;

UPDATE fixture_encounters e
SET stage_order = s.stage_order, round_number = r.round_number
FROM fixture_rounds r JOIN fixture_stages s ON s.id = r.stage_id
WHERE r.id = e.round_id;

-- The existing graph constraints enforce plan and tenant membership. These
-- additional keys keep the ordering fields synchronized on renumbering.
ALTER TABLE fixture_stages ADD UNIQUE (id, stage_order);
ALTER TABLE fixture_rounds ADD UNIQUE (id, round_number);
ALTER TABLE fixture_encounters
  ALTER COLUMN stage_order SET NOT NULL,
  ALTER COLUMN round_number SET NOT NULL,
  ADD FOREIGN KEY (stage_id, stage_order)
    REFERENCES fixture_stages (id, stage_order) ON UPDATE CASCADE ON DELETE CASCADE,
  ADD FOREIGN KEY (round_id, round_number)
    REFERENCES fixture_rounds (id, round_number) ON UPDATE CASCADE ON DELETE CASCADE;

CREATE FUNCTION set_fixture_encounter_order_fields() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  SELECT s.stage_order, r.round_number INTO NEW.stage_order, NEW.round_number
  FROM fixture_rounds r JOIN fixture_stages s ON s.id = r.stage_id
  WHERE r.id = NEW.round_id AND s.id = NEW.stage_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER fixture_encounter_order_fields
  BEFORE INSERT OR UPDATE OF stage_id, round_id ON fixture_encounters
  FOR EACH ROW EXECUTE FUNCTION set_fixture_encounter_order_fields();

-- Match JavaScript Date precision without modifying stored kickoffs. UTC
-- makes the expression independent of the session time zone.
CREATE INDEX fixture_encounters_paired_keyset_index ON fixture_encounters (
  organization_id, competition_id,
  date_trunc('milliseconds', scheduled_start_at AT TIME ZONE 'UTC'),
  stage_order, round_number, id COLLATE "C"
) WHERE home_slot @> '{"kind":"team"}' AND away_slot @> '{"kind":"team"}'
    AND NOT closed_without_result;
