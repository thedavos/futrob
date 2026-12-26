import {
  InMemoryScheduleChangeExpiryFeed,
  PostgresScheduleChangeExpiryFeed,
} from "@/adapters/scheduling/schedule-change-expiry-feed.ts";
import {
  AcceptScheduleChangeProposalUseCase,
  ResolveScheduleChangeRequestUseCase,
  ExpireScheduleChangeProposalUseCase,
  CounterScheduleChangeProposalUseCase,
  CreateScheduleChangeRequestUseCase,
  GetScheduleChangeRequestUseCase,
  EditFixtureEncounterUseCase,
  GenerateCompetitionFixtureUseCase,
  GetCompetitionFixtureUseCase,
  GetCurrentCompetitionFixtureUseCase,
  ListScheduleChangeRequestsUseCase,
  AdvanceFixtureFromOfficialResultUseCase,
  ReconcileCompetitionFixtureUseCase,
  ResolveFixtureTieUseCase,
  CloseSwissRoundUseCase,
  ReconcileSwissRoundsUseCase,
  WithdrawSwissTeamUseCase,
  MaterializeOfficialMatchesForEncounterUseCase,
  RejectScheduleChangeProposalUseCase,
  UpsertEncounterScheduleSnapshotUseCase,
  type EncounterMutationLockPort,
  type EncounterOpenSelectionPort,
  type EncounterParticipantsChangePort,
  type EncounterStartChangePort,
  type FixtureEncounterRescheduleLogPort,
  type EncounterParticipantValidationPort,
  type EncounterScheduleRepository,
  type EncounterWindowReaderPort,
  type CompetitionFixtureSourcePort,
  type FixtureAuditPort,
  type FixturePlanRepository,
  type OfficialMatchRepository,
  type ScheduleChangeApplicationFeedPort,
} from "@futrob/scheduling";
import type { CompetitionRepository } from "@futrob/competitions";
import type {
  AuthorizationPort,
  ClockPort,
  EventPublisherPort,
  TransactionPort,
} from "@futrob/shared-kernel";
import type {
  EncounterSummaryReaderPort,
  OfficialMatchSelectionRepository,
  OfficialResultRepository,
} from "@futrob/results";
import type { Pool } from "pg";
import {
  InMemoryScheduleChangeApplicationFeed,
  PostgresScheduleChangeApplicationFeed,
} from "@/adapters/scheduling/schedule-change-application-feed.ts";
import {
  InMemoryFixtureEncounterRescheduleLog,
  PostgresFixtureEncounterRescheduleLog,
} from "@/adapters/scheduling/fixture-encounter-reschedule-log.ts";
import {
  InMemoryEncounterScheduleRepository,
  PostgresEncounterScheduleRepository,
} from "@/adapters/scheduling/encounter-schedule.repository.ts";
import {
  InMemoryOfficialMatchRepository,
  PostgresOfficialMatchRepository,
} from "@/adapters/scheduling/official-match.repository.ts";
import { CryptoIdGenerator, SystemClock } from "@/adapters/organizations/crypto-ports.ts";
import type { PairedEncounterReader } from "@/application/scheduling/paired-encounters.ts";
import { InMemoryFixturePlanRepository } from "@/adapters/scheduling/fixture-plan.in-memory.repository.ts";
import { PostgresFixturePlanRepository } from "@/adapters/scheduling/fixture-plan.repository.ts";
import {
  InMemoryFixtureAuditPort,
  OfficialResultFixtureEditGuard,
  OfficialResultOccupancyGuard,
  OfficialResultScoreReader,
  PostgresFixtureAuditPort,
} from "@/adapters/scheduling/fixture-editing.adapters.ts";
import {
  InMemorySwissRoundActionLog,
  PostgresSwissRoundActionLog,
} from "@/adapters/scheduling/swiss-round-actions.ts";
import { CompetitionRescheduleRulesAdapter } from "@/adapters/scheduling/competition-reschedule-rules.adapter.ts";
import type { EncounterAuthorizationReader } from "@/adapters/authorization/contextual-authorization.adapter.ts";
import { CompetitionTimeZoneAdapter } from "@/adapters/scheduling/competition-time-zone.adapter.ts";
import {
  InMemoryScheduleChangeRequestRepository,
  PostgresScheduleChangeRequestRepository,
} from "@/adapters/scheduling/schedule-change-request.repository.ts";

export function createSchedulingModule(input: {
  readonly pool: Pool | undefined;
  readonly clock?: ClockPort;
  readonly authorization: AuthorizationPort;
  readonly participants: EncounterParticipantValidationPort;
  readonly fixtureSource: CompetitionFixtureSourcePort;
  readonly eventPublisher: EventPublisherPort;
  readonly transaction: TransactionPort;
  readonly officialResults: Pick<
    OfficialResultRepository,
    "findApprovedByEncounter" | "hasApprovedAmong" | "listByCompetition"
  >;
  readonly officialSelections: Pick<OfficialMatchSelectionRepository, "findLatestByEncounter">;
  readonly encounterMutationLock: EncounterMutationLockPort;
  /** Withdraws or re-associates candidates when an Encounter's Teams or start change. */
  readonly encounterChanges: EncounterParticipantsChangePort & EncounterStartChangePort;
  readonly encounterOpenSelection: EncounterOpenSelectionPort;
  readonly competitions: Pick<CompetitionRepository, "findById">;
}) {
  const inMemoryOfficialMatches = new InMemoryOfficialMatchRepository();
  const officialMatches: OfficialMatchRepository = input.pool
    ? new PostgresOfficialMatchRepository(input.pool)
    : inMemoryOfficialMatches;
  const encounterStore = input.pool
    ? new PostgresEncounterScheduleRepository(input.pool)
    : new InMemoryEncounterScheduleRepository(inMemoryOfficialMatches);
  const encounters: EncounterScheduleRepository = encounterStore;
  const encounterWindow: EncounterWindowReaderPort = encounterStore;
  const encounterAuthorization: EncounterAuthorizationReader = encounterStore;
  const encounterSummaries: EncounterSummaryReaderPort = encounterStore;
  const fixturePlans: FixturePlanRepository & PairedEncounterReader = input.pool
    ? new PostgresFixturePlanRepository(input.pool)
    : new InMemoryFixturePlanRepository();
  const fixtureAudit: FixtureAuditPort = input.pool
    ? new PostgresFixtureAuditPort(input.pool)
    : new InMemoryFixtureAuditPort();
  const inMemoryRequests = new InMemoryScheduleChangeRequestRepository();
  const scheduleChangeRequests = input.pool
    ? new PostgresScheduleChangeRequestRepository(input.pool)
    : inMemoryRequests;
  const inMemoryReschedules = new InMemoryFixtureEncounterRescheduleLog();
  const fixtureReschedules: FixtureEncounterRescheduleLogPort = input.pool
    ? new PostgresFixtureEncounterRescheduleLog(input.pool)
    : inMemoryReschedules;
  const scheduleChangeApplications: ScheduleChangeApplicationFeedPort = input.pool
    ? new PostgresScheduleChangeApplicationFeed(input.pool)
    : new InMemoryScheduleChangeApplicationFeed(inMemoryRequests, inMemoryReschedules);
  const clock = input.clock ?? new SystemClock();
  const ids = new CryptoIdGenerator();
  const editGuard = new OfficialResultFixtureEditGuard(
    officialMatches,
    input.officialResults,
    input.officialSelections,
  );
  const rescheduleRules = new CompetitionRescheduleRulesAdapter({
    competitions: input.competitions,
    fixtures: fixturePlans,
    requests: scheduleChangeRequests,
  });
  const timeZones = new CompetitionTimeZoneAdapter(input.competitions);
  const officialScores = new OfficialResultScoreReader(input.officialResults, fixturePlans);
  const swissActions = input.pool
    ? new PostgresSwissRoundActionLog(input.pool)
    : new InMemorySwissRoundActionLog();
  const reconcileSwissRounds = new ReconcileSwissRoundsUseCase({
    clock,
    editGuard,
    encounters,
    eventPublisher: input.eventPublisher,
    fixtures: fixturePlans,
    matches: officialMatches,
    mutationLock: input.encounterMutationLock,
    openSelections: input.encounterOpenSelection,
    participants: input.encounterChanges,
    scores: officialScores,
    source: input.fixtureSource,
  });
  const negotiation = {
    authorization: input.authorization,
    clock,
    editGuard,
    encounters,
    ids,
    matches: officialMatches,
    mutationLock: input.encounterMutationLock,
    requests: scheduleChangeRequests,
    rules: rescheduleRules,
    transaction: input.transaction,
  };
  return {
    fixtureAudit,
    swissActions,
    encounters,
    encounterWindow,
    encounterAuthorization,
    encounterSummaries,
    officialMatches,
    fixturePlans,
    scheduleChangeRequests,
    rescheduleRules,
    scheduleChangeApplications,
    scheduleChangeExpiryFeed: input.pool
      ? new PostgresScheduleChangeExpiryFeed(input.pool)
      : new InMemoryScheduleChangeExpiryFeed(inMemoryRequests),
    expireScheduleChangeProposal: new ExpireScheduleChangeProposalUseCase(negotiation),
    resolveScheduleChangeRequest: new ResolveScheduleChangeRequestUseCase({
      ...negotiation,
      eventPublisher: input.eventPublisher,
      fixtures: fixturePlans,
      starts: input.encounterChanges,
    }),
    generateFixture: new GenerateCompetitionFixtureUseCase({
      authorization: input.authorization,
      clock,
      encounters,
      eventPublisher: input.eventPublisher,
      fixtures: fixturePlans,
      matches: officialMatches,
      mutationLock: input.encounterMutationLock,
      occupancy: new OfficialResultOccupancyGuard(input.officialResults),
      openSelections: input.encounterOpenSelection,
      source: input.fixtureSource,
      transaction: input.transaction,
    }),
    editFixtureEncounter: new EditFixtureEncounterUseCase({
      authorization: input.authorization,
      audit: fixtureAudit,
      clock,
      editGuard,
      encounters,
      eventPublisher: input.eventPublisher,
      fixtures: fixturePlans,
      ids,
      matches: officialMatches,
      mutationLock: input.encounterMutationLock,
      participants: input.encounterChanges,
      rescheduleLog: fixtureReschedules,
      source: input.fixtureSource,
      starts: input.encounterChanges,
      transaction: input.transaction,
    }),
    createScheduleChangeRequest: new CreateScheduleChangeRequestUseCase({
      authorization: input.authorization,
      clock,
      editGuard,
      encounters,
      eventPublisher: input.eventPublisher,
      ids,
      matches: officialMatches,
      mutationLock: input.encounterMutationLock,
      requests: scheduleChangeRequests,
      rules: rescheduleRules,
      timeZones,
      transaction: input.transaction,
    }),
    acceptScheduleChangeProposal: new AcceptScheduleChangeProposalUseCase({
      ...negotiation,
      eventPublisher: input.eventPublisher,
      fixtures: fixturePlans,
      starts: input.encounterChanges,
    }),
    rejectScheduleChangeProposal: new RejectScheduleChangeProposalUseCase(negotiation),
    counterScheduleChangeProposal: new CounterScheduleChangeProposalUseCase({
      ...negotiation,
      timeZones,
    }),
    listScheduleChangeRequests: new ListScheduleChangeRequestsUseCase(negotiation),
    getScheduleChangeRequest: new GetScheduleChangeRequestUseCase(negotiation),
    getFixture: new GetCompetitionFixtureUseCase({
      authorization: input.authorization,
      fixtures: fixturePlans,
    }),
    getCurrentFixture: new GetCurrentCompetitionFixtureUseCase({
      authorization: input.authorization,
      fixtures: fixturePlans,
    }),
    upsertEncounterSchedule: new UpsertEncounterScheduleSnapshotUseCase({
      authorization: input.authorization,
      encounters,
      fixtureOwnership: fixturePlans,
      matches: officialMatches,
      mutationLock: input.encounterMutationLock,
      participants: input.participants,
      transaction: input.transaction,
    }),
    advanceFixtureFromOfficialResult: new AdvanceFixtureFromOfficialResultUseCase({
      clock,
      editGuard,
      encounters,
      fixtures: fixturePlans,
      matches: officialMatches,
      mutationLock: input.encounterMutationLock,
      participants: input.encounterChanges,
      scores: officialScores,
      source: input.fixtureSource,
      swissRounds: reconcileSwissRounds,
    }),
    reconcileCompetitionFixture: new ReconcileCompetitionFixtureUseCase({
      clock,
      editGuard,
      encounters,
      fixtures: fixturePlans,
      matches: officialMatches,
      mutationLock: input.encounterMutationLock,
      participants: input.encounterChanges,
      scores: officialScores,
      source: input.fixtureSource,
    }),
    resolveFixtureTie: new ResolveFixtureTieUseCase({
      audit: fixtureAudit,
      authorization: input.authorization,
      clock,
      editGuard,
      encounters,
      fixtures: fixturePlans,
      matches: officialMatches,
      mutationLock: input.encounterMutationLock,
      participants: input.encounterChanges,
      scores: officialScores,
      source: input.fixtureSource,
    }),
    reconcileSwissRounds,
    withdrawSwissTeam: new WithdrawSwissTeamUseCase({
      actions: swissActions,
      authorization: input.authorization,
      clock,
      fixtures: fixturePlans,
      reconcile: reconcileSwissRounds,
    }),
    closeSwissRound: new CloseSwissRoundUseCase({
      actions: swissActions,
      authorization: input.authorization,
      clock,
      encounters,
      fixtures: fixturePlans,
      openSelections: input.encounterOpenSelection,
      participants: input.encounterChanges,
      reconcile: reconcileSwissRounds,
      scores: officialScores,
    }),
    materializeOfficialMatches: new MaterializeOfficialMatchesForEncounterUseCase({
      authorization: input.authorization,
      clock,
      encounters,
      ids,
      matches: officialMatches,
    }),
  };
}

export type SchedulingModule = ReturnType<typeof createSchedulingModule>;
