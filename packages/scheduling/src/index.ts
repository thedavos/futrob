export type { Encounter, OfficialMatchSlot } from "./domain/entities/encounter.ts";
export {
  createInitialScheduleChangeRequest,
  currentScheduleChangeProposal,
  type CreateInitialScheduleChangeRequestError,
  type CreateInitialScheduleChangeRequestInput,
  type ScheduleChangeRequest,
  type ScheduleChangeRequestStatus,
  type ScheduleChangeTransition,
} from "./domain/entities/schedule-change-request.ts";
export type {
  ScheduleChangeAuthority,
  ScheduleChangeDecision,
  ScheduleChangeDecisionKind,
  ScheduleChangeResponder,
} from "./domain/entities/schedule-change-decision.ts";
export type {
  ScheduleChangeCommandReceipt,
  ScheduleChangeCommandType,
} from "./domain/entities/schedule-change-command-receipt.ts";
export {
  createScheduleChangeProposal,
  type CreateScheduleChangeProposalInput,
  type ScheduleChangeProposal,
} from "./domain/entities/schedule-change-proposal.ts";
export {
  asFixtureRoundId,
  asFixtureStageId,
  type FixtureEncounter,
  type FixtureFormat,
  type FixtureGenerationSpec,
  type FixtureParticipantSlot,
  type FixturePendingPlaceholderSlot,
  type FixturePlaceholderSlot,
  type FixturePlan,
  type FixturePlanStatus,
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
  type OfficialMatchScheduleChange,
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
  FixtureTieSlot,
  StandingPoints,
} from "./domain/policies/reconcile-fixture-advancement.ts";
export { seriesWinnerSide } from "./domain/policies/reconcile-fixture-advancement.ts";
export type { EncounterParticipantsChangePort } from "./domain/ports/encounter-participants-change.port.ts";
export type { EncounterStartChangePort } from "./domain/ports/encounter-start-change.port.ts";
export type {
  FixtureEncounterReschedule,
  FixtureEncounterRescheduleLogPort,
} from "./domain/ports/fixture-encounter-reschedule-log.port.ts";
export {
  AdvanceFixtureFromOfficialResultUseCase,
  type AdvanceFixtureFromOfficialResultInput,
  type AdvanceFixtureFromOfficialResultOutput,
} from "./application/advance-fixture-from-official-result/advance-fixture-from-official-result.use-case.ts";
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
export {
  EditFixtureEncounterUseCase,
  type EditFixtureEncounterInput,
} from "./application/edit-fixture-encounter.use-case.ts";
export {
  ResolveFixtureTieUseCase,
  type ResolveFixtureTieInput,
} from "./application/resolve-fixture-tie.use-case.ts";
export {
  CreateScheduleChangeRequestUseCase,
  type CreateScheduleChangeRequestInput,
} from "./application/create-schedule-change-request.use-case.ts";
export {
  ListScheduleChangeRequestsUseCase,
  type ListScheduleChangeRequestsError,
  type ListScheduleChangeRequestsInput,
  type ListScheduleChangeRequestsOutput,
} from "./application/list-schedule-change-requests.use-case.ts";
export {
  GetScheduleChangeRequestUseCase,
  type GetScheduleChangeRequestError,
  type GetScheduleChangeRequestInput,
  type ScheduleChangeRequestView,
} from "./application/get-schedule-change-request.use-case.ts";
export type {
  ScheduleChangeAllowedAction,
  ScheduleChangeCreationOptions,
  ScheduleChangeRequestCapabilities,
  ScheduleChangeResponseAction,
  ScheduleChangeResponseBlock,
} from "./domain/policies/schedule-change-capabilities.ts";
export {
  AcceptScheduleChangeProposalUseCase,
  type AcceptScheduleChangeProposalDeps,
  type AcceptScheduleChangeProposalInput,
} from "./application/accept-schedule-change-proposal.use-case.ts";
export {
  RejectScheduleChangeProposalUseCase,
  type RejectScheduleChangeProposalInput,
} from "./application/reject-schedule-change-proposal.use-case.ts";
export {
  CounterScheduleChangeProposalUseCase,
  type CounterScheduleChangeProposalInput,
} from "./application/counter-schedule-change-proposal.use-case.ts";
export type {
  ScheduleChangeCommandInput,
  ScheduleChangeCommandOutput,
} from "./application/schedule-change-command.ts";
export { GetCompetitionFixtureUseCase } from "./application/get-competition-fixture.use-case.ts";
export { GetCurrentCompetitionFixtureUseCase } from "./application/get-current-competition-fixture.use-case.ts";
export {
  EncounterScheduleAuthorizationForbidden,
  InvalidEncounterSchedule,
  EncounterScheduleNotFound,
  FixtureManagedEncounterConflict,
  type UpsertEncounterScheduleError,
  type MaterializeOfficialMatchesError,
} from "./domain/errors/encounter-schedule.errors.ts";
export {
  FixtureAuthorizationForbidden,
  FixtureSourceNotFound,
  FixtureSourceNotPublished,
  FixturePlanNotFound,
  FixtureEncounterNotFound,
  FixtureEncounterNotEditable,
  FixtureUpdateConflict,
  FixtureGenerationConflict,
  FixtureSeedConflict,
  FixtureSupersedeConflict,
  InvalidFixtureConfiguration,
  type EditFixtureEncounterError,
  AdvancementNotReversible,
  FixtureTieCandidateInvalid,
  FixtureTieNotDecided,
  FixtureTieNotPending,
  type AdvanceFixtureFromOfficialResultError,
  type ResolveFixtureTieError,
  NotSwissFixture,
  SwissRoundNotCurrent,
  SwissTeamAlreadyWithdrawn,
  SwissTeamNotParticipant,
  type CloseSwissRoundError,
  type ReconcileSwissRoundsError,
  type WithdrawSwissTeamError,
  type GenerateCompetitionFixtureError,
} from "./domain/errors/fixture.errors.ts";
export {
  ActiveScheduleChangeRequestExists,
  EncounterNotEditableForScheduleChange,
  InvalidScheduleChangeDate,
  InvalidScheduleChangeReason,
  InvalidScheduleChangeRequest,
  InvalidScheduleChangeScope,
  RescheduleLimitReached,
  RescheduleNoticeNotMet,
  ReschedulingDisabled,
  ScheduleChangeRequestForbidden,
  ScheduleChangeRequestIdempotencyConflict,
  ScheduleChangeRequestNotFound,
  ScheduleChangeApprovalNotConfigured,
  ScheduleChangeAuthorityNotRequired,
  ScheduleChangeConsentAlreadyRecorded,
  ScheduleChangeProposalStale,
  ScheduleChangeRequestClosed,
  ScheduleChangeSelfResponseForbidden,
  ScheduleChangeVersionConflict,
  UnknownScheduleChangeRequest,
  type AcceptScheduleChangeProposalError,
  type CounterScheduleChangeProposalError,
  type CreateScheduleChangeRequestError,
  type ScheduleChangeResponseError,
} from "./domain/errors/schedule-change-request.errors.ts";
export type { EncounterCreatedEvent } from "./domain/events/encounter-created.event.ts";
export {
  fixtureGenerationFingerprint,
  fixtureGenerationKey,
  generateFixturePlan,
} from "./domain/policies/generate-fixture-plan.ts";
export {
  isKnockoutFixtureStageKind,
  selectRescheduleStageRules,
} from "./domain/policies/select-reschedule-stage-rules.ts";
export { requiredScheduleChangeAuthorities } from "./domain/policies/schedule-change-approval.ts";
export type { CompetitionWallTime } from "./domain/policies/interpret-competition-wall-time.ts";
export {
  replaceEncounter,
  withoutRounds,
  withRoundEncounters,
} from "./domain/policies/edit-fixture-encounter.ts";
export {
  reconcileSwissRounds,
  type SwissRoundChange,
} from "./domain/policies/reconcile-swiss-rounds.ts";
export {
  defaultSwissRoundCount,
  maxSwissRoundCount,
  pairSwissRound,
  type SwissPairing,
  type SwissTable,
} from "./domain/policies/pair-swiss-round.ts";
export {
  swissByeTeam,
  swissPointsPerBye,
  swissRoundEncounterIds,
  isSwissRoundSettled,
  swissRoundProgress,
  swissRounds,
  swissTeamEncounterIds,
  type SwissRoundProgress,
} from "./domain/policies/swiss-standing-points.ts";
export type { EncounterOpenSelectionPort } from "./domain/ports/encounter-open-selection.port.ts";
export type {
  SwissRoundAction,
  SwissRoundActionLogPort,
} from "./domain/ports/swiss-round-action-log.port.ts";
export {
  ReconcileSwissRoundsUseCase,
  type ReconcileSwissRoundsInput,
  type ReconcileSwissRoundsOutput,
} from "./application/swiss/reconcile-swiss-rounds.use-case.ts";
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
export type { EncounterRescheduledEvent } from "./domain/events/encounter-rescheduled.event.ts";
export type { RescheduleRequestedEvent } from "./domain/events/reschedule-requested.event.ts";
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
export {
  ResolveScheduleChangeRequestUseCase,
  type ResolveScheduleChangeRequestInput,
} from "./application/resolve-schedule-change-request.use-case.ts";
export {
  ScheduleChangeResponseWindowClosed,
  InvalidScheduleChangeResolution,
  type ResolveScheduleChangeRequestError,
} from "./domain/errors/schedule-change-request.errors.ts";
export { interpretCompetitionWallTime } from "./domain/policies/interpret-competition-wall-time.ts";
