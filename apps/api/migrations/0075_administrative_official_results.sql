-- #356: an operator officializes an Encounter without a Team agreement (manual result,
-- walkover or administrative defeat). Every slot is either a provider match or an
-- administrative score; the slot source lives in the `official_results.slots` JSON, which
-- needs no DDL (rows without `source` are provider slots).

-- 1. Official results record the administrative decision ----------------------------------

ALTER TABLE official_results
  DROP CONSTRAINT IF EXISTS official_results_approval_basis_check;
ALTER TABLE official_results
  ADD CONSTRAINT official_results_approval_basis_check
    CHECK (approval_basis IN ('team_agreement', 'operator_resolution', 'administrative'));

-- No foreign key to teams, like every other Team reference in results and statistics.
ALTER TABLE official_results
  ADD COLUMN IF NOT EXISTS administrative_kind TEXT
    CHECK (administrative_kind IN ('manual_result', 'walkover', 'administrative_defeat')),
  ADD COLUMN IF NOT EXISTS administrative_winning_team_id TEXT;

ALTER TABLE official_results
  ADD CONSTRAINT official_results_administrative_decision_check CHECK (
    (
      approval_basis IS DISTINCT FROM 'administrative'
      AND administrative_kind IS NULL
      AND administrative_winning_team_id IS NULL
    )
    OR (
      approval_basis = 'administrative'
      AND administrative_kind = 'manual_result'
      AND administrative_winning_team_id IS NULL
    )
    OR (
      approval_basis = 'administrative'
      AND administrative_kind IN ('walkover', 'administrative_defeat')
      AND administrative_winning_team_id IS NOT NULL
    )
  );

-- 2. Audit action and dispute resolution ---------------------------------------------------

ALTER TABLE official_selection_actions
  DROP CONSTRAINT official_selection_actions_action_type_check;
ALTER TABLE official_selection_actions
  ADD CONSTRAINT official_selection_actions_action_type_check CHECK (action_type IN (
    'proposed', 'confirmed', 'approved', 'integrity_review_required', 'rejected',
    'alternative_proposed', 'dispute_opened', 'review_started', 'dispute_resolved_approved',
    'returned_to_selection', 'voided', 'reference_reuse_rejected', 'legacy_review_required',
    'confirmation_expired', 'administrative_result_approved'
  ));

ALTER TABLE match_disputes
  DROP CONSTRAINT IF EXISTS match_disputes_resolution_check;
ALTER TABLE match_disputes
  ADD CONSTRAINT match_disputes_resolution_check
    CHECK (resolution IN ('approved_proposal', 'returned_to_selection', 'administrative_result'));

-- 3. Team contributions of administrative slots --------------------------------------------
-- They count for the table and the fixture, carry no metrics and have no provider club,
-- platform or game edition.

ALTER TABLE team_match_contributions
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'provider'
    CHECK (source IN ('provider', 'administrative'));

ALTER TABLE team_match_contributions
  ALTER COLUMN external_club_id DROP NOT NULL,
  ALTER COLUMN platform DROP NOT NULL,
  ALTER COLUMN game_edition DROP NOT NULL;

ALTER TABLE team_match_contributions
  ADD CONSTRAINT team_match_contributions_provider_fields_check CHECK (
    source = 'administrative'
    OR (external_club_id IS NOT NULL AND platform IS NOT NULL AND game_edition IS NOT NULL)
  );
