export type { Encounter, OfficialMatchSlot } from "./domain/entities/encounter.ts";
export {
  createInitialScheduleChangeRequest,
  currentScheduleChangeProposal,
  type ScheduleChangeRequest,
  type ScheduleChangeTransition,
} from "./domain/entities/schedule-change-request.ts";
export type {
  ScheduleChangeDecision,
  ScheduleChangeResponder,
} from "./domain/entities/schedule-change-decision.ts";
export type { ScheduleChangeCommandReceipt } from "./domain/entities/schedule-change-command-receipt.ts";
export { type ScheduleChangeProposal } from "./domain/entities/schedule-change-proposal.ts";
export {
  asFixtureRoundId,
  asFixtureStageId,
  type FixtureEncounter,
  type FixtureFormat,
  type FixtureParticipantSlot,
  type FixturePlaceholderSlot,
  type FixturePlan,
  type FixtureRound,
  type FixtureRoundId,
  type FixtureSeries,
  type FixtureStage,
  type FixtureStageId,
  type FixtureTie,
  type SeriesResolutionMode,
} from "./domain/entities/fixture-plan.ts";
export type { EncounterScheduleSnapshot } from "./domain/entities/encounter-schedule-snapshot.ts";
export type { OfficialMatch, OfficialMatchStatus } from "./domain/entities/official-match.ts";
export type { ScheduleChangeApplication } from "./domain/entities/schedule-change-application.ts";
export {
  encounterStartOf,
  officialMatchSchedules,
  type OfficialMatchSchedule,
} from "./domain/policies/official-match-schedule.ts";
export type {
  EncounterParticipantValidationPort,
  EncounterScheduleRepository,
} from "./domain/ports/encounter-schedule.repository.ts";
export type { EncounterWindowReaderPort } from "./domain/ports/encounter-window-reader.port.ts";
export type {
  CompetitionRescheduleRules,
  CompetitionRescheduleRulesPort,
} from "./domain/ports/competition-reschedule-rules.port.ts";
export type {
  ScheduleChangeCommitOutcome,
  ScheduleChangeRequestRepository,
} from "./domain/ports/schedule-change-request.repository.ts";
export type {
  AppliedScheduleChange,
  ScheduleChangeApplicationFeedPort,
  ScheduleChangeSource,
} from "./domain/ports/schedule-change-application-feed.port.ts";
export type { CompetitionTimeZonePort } from "./domain/ports/competition-time-zone.port.ts";
export type { OfficialMatchRepository } from "./domain/ports/official-match.repository.ts";
export type { EncounterMutationLockPort } from "./domain/ports/encounter-mutation-lock.port.ts";
export type {
  ActiveEncounterPlacement,
  CompetitionFixtureSourcePort,
  CompetitionFixtureSourceSnapshot,
  FixturePlanRepository,
} from "./domain/ports/fixture-plan.repository.ts";
export type {
  OfficialEncounterScore,
  OfficialEncounterScoreReaderPort,
} from "./domain/ports/official-encounter-score-reader.port.ts";
export type {
  FixtureSide,
  StandingPoints,
} from "./domain/policies/reconcile-fixture-advancement.ts";
export { seriesWinnerSide } from "./domain/policies/reconcile-fixture-advancement.ts";
export type { EncounterParticipantsChangePort } from "./domain/ports/encounter-participants-change.port.ts";
export type { EncounterStartChangePort } from "./domain/ports/encounter-start-change.port.ts";
export type {
  FixtureEncounterReschedule,
  FixtureEncounterRescheduleLogPort,
} from "./domain/ports/fixture-encounter-reschedule-log.port.ts";
export { AdvanceFixtureFromOfficialResultUseCase } from "./application/advance-fixture-from-official-result/advance-fixture-from-official-result.use-case.ts";
export {
  ReconcileCompetitionFixtureUseCase,
  type ReconcileCompetitionFixtureError,
  type ReconcileCompetitionFixtureInput,
  type ReconcileCompetitionFixtureOutput,
} from "./application/reconcile-competition-fixture/reconcile-competition-fixture.use-case.ts";
export type {
  FixtureAuditAction,
  FixtureAuditEntry,
  FixtureAuditPort,
  FixtureEncounterEditGuardPort,
  FixtureOccupancyGuardPort,
  ScheduleChangeRequestEditGuardPort,
} from "./domain/ports/fixture-editing.ports.ts";
export { UpsertEncounterScheduleSnapshotUseCase } from "./application/upsert-encounter-schedule-snapshot.use-case.ts";
export {
  MaterializeOfficialMatchesForEncounterUseCase,
  type MaterializeOfficialMatchesForEncounterInput,
} from "./application/materialize-official-matches-for-encounter.use-case.ts";
export {
  GenerateCompetitionFixtureUseCase,
  type GenerateCompetitionFixtureInput,
} from "./application/generate-competition-fixture.use-case.ts";
export { EditFixtureEncounterUseCase } from "./application/edit-fixture-encounter.use-case.ts";
export {
  ResolveFixtureTieUseCase,
  type ResolveFixtureTieInput,
} from "./application/resolve-fixture-tie.use-case.ts";
export { CreateScheduleChangeRequestUseCase } from "./application/create-schedule-change-request.use-case.ts";
export {
  ListScheduleChangeRequestsUseCase,
  type ListScheduleChangeRequestsOutput,
} from "./application/list-schedule-change-requests.use-case.ts";
export { GetScheduleChangeRequestUseCase } from "./application/get-schedule-change-request.use-case.ts";
export type {
  ScheduleChangeRequestCapabilities,
  ScheduleChangeResponseAction,
} from "./domain/policies/schedule-change-capabilities.ts";
export {
  AcceptScheduleChangeProposalUseCase,
  type AcceptScheduleChangeProposalDeps,
} from "./application/accept-schedule-change-proposal.use-case.ts";
export { RejectScheduleChangeProposalUseCase } from "./application/reject-schedule-change-proposal.use-case.ts";
export { CounterScheduleChangeProposalUseCase } from "./application/counter-schedule-change-proposal.use-case.ts";
export type { ScheduleChangeCommandOutput } from "./application/schedule-change-command.ts";
export { GetCompetitionFixtureUseCase } from "./application/get-competition-fixture.use-case.ts";
export { GetCurrentCompetitionFixtureUseCase } from "./application/get-current-competition-fixture.use-case.ts";
export {
  EncounterScheduleNotFound,
  type MaterializeOfficialMatchesError,
} from "./domain/errors/encounter-schedule.errors.ts";
export {
  FixtureSourceNotFound,
  FixturePlanNotFound,
  FixtureUpdateConflict,
  AdvancementNotReversible,
  FixtureTieCandidateInvalid,
  FixtureTieNotDecided,
  FixtureTieNotPending,
  type ResolveFixtureTieError,
  type CloseSwissRoundError,
  type WithdrawSwissTeamError,
  type GenerateCompetitionFixtureError,
} from "./domain/errors/fixture.errors.ts";
export {
  ActiveScheduleChangeRequestExists,
  RescheduleNoticeNotMet,
  ReschedulingDisabled,
  ScheduleChangeRequestIdempotencyConflict,
  ScheduleChangeRequestNotFound,
  ScheduleChangeVersionConflict,
} from "./domain/errors/schedule-change-request.errors.ts";
export {
  fixtureGenerationFingerprint,
  fixtureGenerationKey,
  generateFixturePlan,
} from "./domain/policies/generate-fixture-plan.ts";
export { selectRescheduleStageRules } from "./domain/policies/select-reschedule-stage-rules.ts";
export { requiredScheduleChangeAuthorities } from "./domain/policies/schedule-change-approval.ts";
export type { CompetitionWallTime } from "./domain/policies/interpret-competition-wall-time.ts";
export {
  replaceEncounter,
  withoutRounds,
  withRoundEncounters,
} from "./domain/policies/edit-fixture-encounter.ts";
export { reconcileSwissRounds } from "./domain/policies/reconcile-swiss-rounds.ts";
export {
  swissByeTeam,
  swissPointsPerBye,
  swissRoundEncounterIds,
  isSwissRoundSettled,
  swissRoundProgress,
  swissRounds,
  swissTeamEncounterIds,
} from "./domain/policies/swiss-standing-points.ts";
export type { EncounterOpenSelectionPort } from "./domain/ports/encounter-open-selection.port.ts";
export type {
  SwissRoundAction,
  SwissRoundActionLogPort,
} from "./domain/ports/swiss-round-action-log.port.ts";
export { ReconcileSwissRoundsUseCase } from "./application/swiss/reconcile-swiss-rounds.use-case.ts";
export {
  WithdrawSwissTeamUseCase,
  type WithdrawSwissTeamInput,
} from "./application/swiss/withdraw-swiss-team.use-case.ts";
export {
  CloseSwissRoundUseCase,
  type CloseSwissRoundInput,
} from "./application/swiss/close-swiss-round.use-case.ts";
export {
  rescheduleScopesConflict,
  type RescheduleScope,
} from "./domain/value-objects/reschedule-scope.ts";
export {
  ENCOUNTER_PERMISSION,
  ENCOUNTER_PERMISSIONS,
} from "./domain/policies/encounter-permissions.ts";
export type {
  ScheduleChangeAction,
  ScheduleChangeResolution,
} from "./domain/entities/schedule-change-action.ts";
export type {
  DueScheduleChangeRequest,
  ScheduleChangeExpiryFeedPort,
} from "./domain/ports/schedule-change-expiry-feed.port.ts";
export { ExpireScheduleChangeProposalUseCase } from "./application/expire-schedule-change-proposal.use-case.ts";
export { ResolveScheduleChangeRequestUseCase } from "./application/resolve-schedule-change-request.use-case.ts";
export { interpretCompetitionWallTime } from "./domain/policies/interpret-competition-wall-time.ts";
