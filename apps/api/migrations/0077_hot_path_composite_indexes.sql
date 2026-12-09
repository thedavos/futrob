-- Hot-path indexes for predicates the Postgres adapters already run (#402).
-- Each index was compared with EXPLAIN (ANALYZE, BUFFERS) on representative data.
-- The runner applies this file in one transaction, so writes to these tables wait
-- while the indexes build.

-- official-result.repository listByCompetition: the organization filter is optional.
CREATE INDEX IF NOT EXISTS official_results_competition_encounter_index
  ON official_results (competition_id, encounter_id, revision);

-- fixture-plan.repository loads rounds and encounters by plan in this order.
CREATE INDEX IF NOT EXISTS fixture_rounds_plan_order_index
  ON fixture_rounds (fixture_plan_id, stage_id, round_number);

CREATE INDEX IF NOT EXISTS fixture_encounters_plan_order_index
  ON fixture_encounters (fixture_plan_id, round_id, encounter_order);

-- Statistics read, replace and rebuild contributions by encounter (and revision)
-- or by competition.
CREATE INDEX IF NOT EXISTS player_match_contributions_encounter_index
  ON player_match_contributions (encounter_id, revision);

CREATE INDEX IF NOT EXISTS player_match_contributions_competition_index
  ON player_match_contributions (competition_id);

CREATE INDEX IF NOT EXISTS team_match_contributions_encounter_index
  ON team_match_contributions (encounter_id, revision);

-- findByCorrelation's identifier branch. The provider id branch already uses
-- player_game_accounts_provider_external_unique.
CREATE INDEX IF NOT EXISTS player_game_accounts_identifier_index
  ON player_game_accounts (normalized_identifier, platform, game_edition);

-- Open disputes of a competition. Only live selections are listed.
CREATE INDEX IF NOT EXISTS official_match_selections_live_status_index
  ON official_match_selections (organization_id, competition_id, status)
  WHERE superseded_at IS NULL;

-- claimDue orders by id COLLATE "C"; the old index needed an extra sort step.
DROP INDEX IF EXISTS email_outbox_due_index;
CREATE INDEX email_outbox_due_index
  ON email_outbox (next_attempt_at, id COLLATE "C")
  WHERE status = 'pending';

-- Account deletion clears messages by recipient, and ON DELETE CASCADE from actors.
CREATE INDEX IF NOT EXISTS email_outbox_recipient_index
  ON email_outbox (recipient_actor_id);

-- Competition staff and captains of an organization, by role.
CREATE INDEX IF NOT EXISTS competition_memberships_organization_role_index
  ON competition_memberships (organization_id, role, actor_id);

-- Organization audit sources filter by organization and order by event time.
CREATE INDEX IF NOT EXISTS official_selection_actions_organization_time_index
  ON official_selection_actions (organization_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS activity_entries_organization_audit_index
  ON activity_entries (organization_id, kind, opened_at DESC)
  WHERE audience = 'organization';

CREATE INDEX IF NOT EXISTS provider_sync_jobs_organization_created_index
  ON provider_sync_jobs (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS provider_sync_jobs_organization_completed_index
  ON provider_sync_jobs (organization_id, completed_at DESC)
  WHERE status = 'succeeded';
