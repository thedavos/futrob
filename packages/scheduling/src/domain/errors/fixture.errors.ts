import {
  TaggedError,
  type CompetitionId,
  type EncounterId,
  type Permission,
  type TeamId,
} from "@futrob/shared-kernel";

export class FixtureAuthorizationForbidden extends TaggedError("FixtureAuthorizationForbidden")<{
  code: "authorization.forbidden";
  message: string;
  permission: Permission;
}> {}

export class FixtureSourceNotFound extends TaggedError("FixtureSourceNotFound")<{
  code: "scheduling.fixture_source_not_found";
  message: string;
  competitionId: CompetitionId;
}> {}

export class FixtureSourceNotPublished extends TaggedError("FixtureSourceNotPublished")<{
  code: "scheduling.fixture_source_not_published";
  message: string;
  competitionId: CompetitionId;
}> {}

export class InvalidFixtureConfiguration extends TaggedError("InvalidFixtureConfiguration")<{
  code: "scheduling.invalid_fixture_configuration";
  message: string;
}> {}

export class FixturePlanNotFound extends TaggedError("FixturePlanNotFound")<{
  code: "scheduling.fixture_plan_not_found";
  message: string;
  competitionId: CompetitionId;
}> {}

export class FixtureEncounterNotFound extends TaggedError("FixtureEncounterNotFound")<{
  code: "scheduling.fixture_encounter_not_found";
  message: string;
  encounterId: EncounterId;
}> {}

export class FixtureEncounterNotEditable extends TaggedError("FixtureEncounterNotEditable")<{
  code: "scheduling.fixture_encounter_not_editable";
  message: string;
  encounterId: EncounterId;
}> {}

export class FixtureUpdateConflict extends TaggedError("FixtureUpdateConflict")<{
  code: "scheduling.fixture_update_conflict";
  message: string;
}> {}

export class FixtureGenerationConflict extends TaggedError("FixtureGenerationConflict")<{
  code: "scheduling.fixture_generation_conflict";
  message: string;
}> {}

export class FixtureSupersedeConflict extends TaggedError("FixtureSupersedeConflict")<{
  code: "scheduling.fixture_supersede_conflict";
  message: string;
}> {}

/** The seed sent does not name the competition's approved Teams any more. */
export class FixtureSeedConflict extends TaggedError("FixtureSeedConflict")<{
  code: "scheduling.fixture_seed_conflict";
  message: string;
}> {}

export type GenerateCompetitionFixtureError =
  | FixtureAuthorizationForbidden
  | FixtureSourceNotFound
  | FixtureSourceNotPublished
  | InvalidFixtureConfiguration
  | FixtureGenerationConflict
  | FixtureSeedConflict
  | FixtureSupersedeConflict;

export type EditFixtureEncounterError =
  | FixtureAuthorizationForbidden
  | FixturePlanNotFound
  | FixtureEncounterNotFound
  | FixtureEncounterNotEditable
  | InvalidFixtureConfiguration
  | FixtureUpdateConflict;

/** DEC-017: the slot is not waiting on a tie, so the organizer has nothing to decide there. */
export class FixtureTieNotPending extends TaggedError("FixtureTieNotPending")<{
  code: "scheduling.fixture_tie_not_pending";
  message: string;
  encounterId: EncounterId;
}> {}

/** The slot holds no organizer choice to clear. */
export class FixtureTieNotDecided extends TaggedError("FixtureTieNotDecided")<{
  code: "scheduling.fixture_tie_not_decided";
  message: string;
  encounterId: EncounterId;
}> {}

/** The Team is not one of the tied Teams this slot may take. */
export class FixtureTieCandidateInvalid extends TaggedError("FixtureTieCandidateInvalid")<{
  code: "scheduling.fixture_tie_candidate_invalid";
  message: string;
  encounterId: EncounterId;
  teamId: TeamId;
}> {}

/** The destination already has a selection or official result, so its Team cannot change. */
export class AdvancementNotReversible extends TaggedError("AdvancementNotReversible")<{
  code: "scheduling.advancement_not_reversible";
  message: string;
  encounterId: EncounterId;
}> {}

export type AdvanceFixtureFromOfficialResultError =
  | FixtureSourceNotFound
  | AdvancementNotReversible
  | FixtureUpdateConflict;

export type ResolveFixtureTieError =
  | FixtureAuthorizationForbidden
  | FixturePlanNotFound
  | FixtureEncounterNotFound
  | FixtureSourceNotFound
  | InvalidFixtureConfiguration
  | FixtureTieNotPending
  | FixtureTieNotDecided
  | FixtureTieCandidateInvalid
  | AdvancementNotReversible
  | FixtureUpdateConflict;

export class NotSwissFixture extends TaggedError("NotSwissFixture")<{
  code: "scheduling.not_swiss_fixture";
  message: string;
  fixturePlanId: string;
}> {}

export class SwissTeamNotParticipant extends TaggedError("SwissTeamNotParticipant")<{
  code: "scheduling.swiss_team_not_participant";
  message: string;
  teamId: TeamId;
}> {}

export class SwissTeamAlreadyWithdrawn extends TaggedError("SwissTeamAlreadyWithdrawn")<{
  code: "scheduling.swiss_team_already_withdrawn";
  message: string;
  teamId: TeamId;
}> {}

export class SwissRoundNotCurrent extends TaggedError("SwissRoundNotCurrent")<{
  code: "scheduling.swiss_round_not_current";
  message: string;
  roundNumber: number;
}> {}

export type ReconcileSwissRoundsError =
  | FixtureSourceNotFound
  | AdvancementNotReversible
  | FixtureUpdateConflict;

type SwissCommandError =
  | FixtureAuthorizationForbidden
  | FixturePlanNotFound
  | InvalidFixtureConfiguration
  | NotSwissFixture
  | ReconcileSwissRoundsError;

export type WithdrawSwissTeamError =
  | SwissCommandError
  | SwissTeamNotParticipant
  | SwissTeamAlreadyWithdrawn;

export type CloseSwissRoundError = SwissCommandError | SwissRoundNotCurrent;
