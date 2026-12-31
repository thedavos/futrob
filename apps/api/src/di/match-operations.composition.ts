import type {
  AuthorizationBatchPort,
  AuthorizationPort,
  ClockPort,
  EventPublisherPort,
  IdGeneratorPort,
  TransactionPort,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import type { ProviderMatchRepository } from "@futrob/game-data";
import { SchedulingEncounterStageReader } from "@/adapters/statistics/encounter-stage-reader.ts";
import { CachedGameDataProviderAdapter } from "@/adapters/game-data/resilience/cached-game-data-provider.adapter.ts";
import { EaClubsGameDataAdapter } from "@/adapters/game-data/ea-clubs/ea-clubs-game-data.adapter.ts";
import { ManualGameDataAdapter } from "@/adapters/game-data/manual/manual-game-data.adapter.ts";
import { AdministrativeOriginBridge } from "@/adapters/results/administrative-origin.bridge.ts";
import { FixtureSeriesResolutionReader } from "@/adapters/results/series-resolution.bridge.ts";
import {
  RepositoryProviderMatchReader,
  ResultSourceMatchReader,
  RosterTeamRepresentationReader,
  SchedulingEncounterIdentityReader,
  SchedulingEncounterReader,
} from "@/adapters/results/bridges.ts";
import {
  InMemoryOfficialMatchSelectionRepository,
  InMemoryOfficialResultRepository,
  PostgresOfficialMatchSelectionRepository,
  PostgresOfficialResultRepository,
} from "@/adapters/results/official-result.repository.ts";
import { CompetitionFixtureSourceAdapter } from "@/adapters/scheduling/competition-fixture-source.ts";
import {
  InMemoryEncounterMutationLock,
  PostgresEncounterMutationLock,
} from "@/adapters/scheduling/encounter-mutation-lock.ts";
import { ResultsCandidateEligibilityAdapter } from "@/adapters/scheduling/results-candidate-eligibility.adapter.ts";
import { ResultsOpenSelectionAdapter } from "@/adapters/scheduling/results-open-selection.adapter.ts";
import { ListCompetitionDisputesQuery } from "@/application/results/list-competition-disputes.query.ts";
import { RecalculateRescheduledCandidates } from "@/application/results/recalculate-rescheduled-candidates.ts";
import {
  InMemoryCandidateAnnouncements,
  PostgresCandidateAnnouncements,
} from "@/adapters/notifications/ea-candidate-announcements.ts";
import { RunConfirmationExpiry } from "@/application/results/run-confirmation-expiry.ts";
import {
  DEFAULT_UPCOMING_MATCH_WINDOW_MINUTES,
  RunUpcomingMatchReminders,
} from "@/application/notifications/upcoming-match-reminders.ts";
import { CancelStaleScheduleChanges } from "@/application/scheduling/cancel-stale-schedule-changes.ts";
import { RunScheduleChangeExpiry } from "@/application/scheduling/run-schedule-change-expiry.ts";
import { EaCandidatesActivity } from "@/application/notifications/ea-candidates-activity.ts";
import { findProvisionedSystemActor } from "@/adapters/identity/configured-system-actor.ts";
import type { BillingModule } from "./billing.module.ts";
import type { CompetitionsModule } from "./competitions.module.ts";
import { DeferredEncounterOpenSelectionPort } from "./deferred-encounter-open-selection.port.ts";
import { DeferredEncounterParticipantsChangePort } from "./deferred-encounter-participants.port.ts";
import { createEncounterReads } from "./encounter-reads.composition.ts";
import { createGameDataPersistence } from "./game-data-persistence.composition.ts";
import { createGameDataModule } from "./game-data.module.ts";
import type { IdentityModule } from "./identity.module.ts";
import {
  activityEmailSources,
  createActivityFeed,
  type EmailSettings,
} from "./notifications.module.ts";
import {
  createOfficialSelectionCommands,
  createVoidOfficialResultAndUnproject,
} from "./official-selection.commands.ts";
import type { OrganizationsModule } from "./organizations.module.ts";
import { createPublicPortalModule } from "./public-portal.module.ts";
import { createResultsModule } from "./results.module.ts";
import { createRebuildTransactionPort } from "@/adapters/persistence/pg-transaction.ts";
import { createSanctions, SanctionPointDeductionReader } from "./sanctions.composition.ts";
import { createSchedulingModule } from "./scheduling.module.ts";
import { createStatisticsModule } from "./statistics.module.ts";
import { createFixtureTieCommands } from "./fixture-tie.commands.ts";
import { createSwissRoundCommands } from "./swiss-round.commands.ts";
import type { TeamsModule } from "./teams.module.ts";

export interface MatchOperationsInput {
  readonly pool: Pool | undefined;
  readonly fetcher: typeof fetch;
  readonly eaClubsBaseUrl: string;
  readonly providerMatches?: ProviderMatchRepository;
  readonly clock: ClockPort;
  readonly ids: IdGeneratorPort;
  readonly transaction: TransactionPort;
  readonly eventPublisher: EventPublisherPort;
  readonly authorization: AuthorizationPort & AuthorizationBatchPort;
  readonly bindAuthorization: (
    scheduling: ReturnType<typeof createSchedulingModule>,
  ) => AuthorizationPort;
  readonly billing: BillingModule;
  readonly organizations: OrganizationsModule;
  readonly identity: IdentityModule;
  readonly competitions: CompetitionsModule;
  readonly teams: TeamsModule;
  readonly email?: EmailSettings;
  readonly resultsSystemActorId?: string;
  readonly schedulingSystemActorId?: string;
}

/**
 * Composes the scheduling → game-data → results → statistics → portal/activity
 * slice and keeps its deferred cross-BC ports bound locally before returning.
 */
export function createMatchOperations(input: MatchOperationsInput) {
  const { pool, clock, ids, transaction, eventPublisher, authorization } = input;
  const { billing, organizations, identity, competitions, teams } = input;
  const rebuildTransaction = createRebuildTransactionPort(pool);

  const {
    providerMatches,
    manualCaptures,
    rawObservations,
    providerSyncJobs,
    providerCircuit,
    providerCache,
    providerHealth,
  } = createGameDataPersistence(pool, clock, input.providerMatches);

  const eaAdapter = new EaClubsGameDataAdapter({
    fetcher: input.fetcher,
    baseUrl: input.eaClubsBaseUrl,
    timeoutMs: 10_000,
    circuit: providerCircuit,
    clock,
    health: providerHealth,
  });
  const eaProvider = new CachedGameDataProviderAdapter(eaAdapter, {
    cache: providerCache,
    clock,
    ids,
    sleep: (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)),
    searchTtlMs: 30_000,
    clubTtlMs: 300_000,
    staleMs: 300_000,
    health: providerHealth,
  });

  const encounterMutationLock = pool
    ? new PostgresEncounterMutationLock(pool)
    : new InMemoryEncounterMutationLock();
  const officialResults = pool
    ? new PostgresOfficialResultRepository(pool)
    : new InMemoryOfficialResultRepository();
  const officialSelections = pool
    ? new PostgresOfficialMatchSelectionRepository(pool)
    : new InMemoryOfficialMatchSelectionRepository();

  const encounterParticipants = new DeferredEncounterParticipantsChangePort();
  const encounterOpenSelection = new DeferredEncounterOpenSelectionPort();
  const fixtureSource = new CompetitionFixtureSourceAdapter({
    competitions: competitions.repository,
    entries: competitions.entryRepository,
    sanctions: competitions.sanctionRepository,
  });

  const scheduling = createSchedulingModule({
    clock,
    pool,
    authorization,
    eventPublisher,
    transaction,
    officialResults,
    officialSelections,
    encounterMutationLock,
    encounterChanges: encounterParticipants,
    encounterOpenSelection,
    competitions: competitions.repository,
    fixtureSource,
    participants: {
      async isApprovedParticipant({ organizationId, competitionId, teamId }) {
        const [team, entry] = await Promise.all([
          teams.repositories.teams.findById(organizationId, teamId),
          competitions.entryRepository.findByCompetitionAndTeam(
            organizationId,
            competitionId,
            teamId,
          ),
        ]);
        return Boolean(team && entry?.status === "approved");
      },
    },
  });

  const boundAuthorization = input.bindAuthorization(scheduling);

  const encounterReader = new SchedulingEncounterReader(
    scheduling.encounters,
    scheduling.officialMatches,
    teams.externalClubConnections,
    competitions.resultSources,
  );
  const encounterIdentity = new SchedulingEncounterIdentityReader(scheduling.encounters);
  const teamRepresentation = new RosterTeamRepresentationReader({
    profiles: teams.repositories.profiles,
    rosters: teams.repositories.rosters,
    entries: competitions.entryRepository,
  });
  const results = createResultsModule({
    pool,
    authorization,
    eventPublisher,
    encounterReader,
    encounterSummaries: scheduling.encounterSummaries,
    providerMatches: new ResultSourceMatchReader(
      new RepositoryProviderMatchReader(providerMatches, teams.externalClubConnections),
      manualCaptures,
    ),
    teamRepresentation,
    administrativeOrigins: new AdministrativeOriginBridge({
      scheduleChangeRequests: scheduling.scheduleChangeRequests,
      sanctions: competitions.sanctionRepository,
    }),
    seriesResolution: new FixtureSeriesResolutionReader(scheduling.fixturePlans),
    results: officialResults,
    selections: officialSelections,
    clock,
    ids,
  });
  const activityFeed = createActivityFeed({
    pool,
    clock,
    ids,
    email: input.email,
    sources: activityEmailSources({ organizations, identity, billing, competitions, teams }),
    transaction,
    authorization: boundAuthorization,
    encounterReader: encounterIdentity,
    competitions,
    teams,
    scheduling,
  });
  encounterParticipants.bind(
    new CancelStaleScheduleChanges({
      candidates: new ResultsCandidateEligibilityAdapter(results),
      requests: scheduling.scheduleChangeRequests,
      activity: activityFeed.notifications.writer,
      clock,
    }),
  );
  const candidateNotices = new EaCandidatesActivity({
    writer: activityFeed.notifications.writer,
    encounterReader,
    readers: { competitions: competitions.repository, teams: teams.repositories.teams },
    transaction,
    announcements: pool
      ? new PostgresCandidateAnnouncements(pool)
      : new InMemoryCandidateAnnouncements(),
    clock,
    resolveSystemActor: () => findProvisionedSystemActor(pool, input.resultsSystemActorId),
  });

  const gameData = createGameDataModule({
    providers: [eaProvider, new ManualGameDataAdapter()],
    crestClubInfo: eaAdapter,
    ingestion: eaProvider,
    providerMatches,
    manualCaptures,
    teamRepresentation,
    encounterLock: encounterMutationLock,
    rawObservations,
    jobs: providerSyncJobs,
    pool,
    scheduling,
    competitions: competitions.repository,
    resultSources: competitions.resultSources,
    teams,
    contacts: identity.contacts,
    results,
    candidates: candidateNotices,
    syncQuota: billing.planLimits.providerSyncQuota,
    automaticSync: billing.planLimits.automaticProviderSync,
    authorization,
    ids,
    clock,
    maxJobAttempts: 4,
    transaction,
    health: providerHealth,
  });

  const statistics = createStatisticsModule({
    pool: pool ?? null,
    resultReader: results.officialResultReader,
    accounts: teams.repositories.accounts,
    rosters: teams.repositories.rosters,
    profiles: teams.repositories.profiles,
    competitions: competitions.repository,
    entries: competitions.entryRepository,
    fixturePlans: scheduling.fixturePlans,
    fixtureSource,
    authorization: boundAuthorization,
    performanceRankingAccess: billing.planLimits.performanceRanking,
    encounterReader: encounterIdentity,
    encounterStages: new SchedulingEncounterStageReader(scheduling.encounterAuthorization),
    pointDeductions: new SanctionPointDeductionReader(competitions.sanctionRepository),
    transaction,
    eventPublisher,
  });

  const publicPortal = createPublicPortalModule({
    fetcher: input.fetcher,
    clock,
    organizations: organizations.repositories.organizations,
    discovery: competitions.discovery,
    competitions: competitions.repository,
    entries: competitions.entryRepository,
    standings: statistics.ports.standings,
    fixtureSource,
    rankings: statistics.ports.rankings,
    fixturePlans: scheduling.fixturePlans,
    officialResults: results.officialResultReader,
    teams: teams.repositories.teams,
    rosters: teams.repositories.rosters,
    accounts: teams.repositories.accounts,
    connections: teams.externalClubConnections,
  });

  encounterOpenSelection.bind(new ResultsOpenSelectionAdapter(results, activityFeed.selection));

  const officialSelection = createOfficialSelectionCommands({
    results,
    scheduling,
    statistics,
    transaction,
    encounterLock: encounterMutationLock,
    encounterReader: encounterIdentity,
    clock,
    activity: activityFeed.selection,
  });
  const encounterReads = createEncounterReads({
    authorization,
    clock,
    competitions,
    teams,
    readCachedExternalClub: (providerKey, request) =>
      providerKey === eaProvider.key
        ? eaProvider.readCachedClubInfo(request)
        : Promise.resolve(null),
    scheduling,
    results,
  });
  const listCompetitionDisputes = new ListCompetitionDisputesQuery({
    disputes: results.listCompetitionDisputes,
    competitions: competitions.repository,
    teams: teams.repositories.teams,
  });
  const voidOfficialResultAndUnproject = createVoidOfficialResultAndUnproject({
    results,
    scheduling,
    statistics,
    transaction,
    encounterLock: encounterMutationLock,
    activity: activityFeed.selection,
  });
  const swissRoundCommands = createSwissRoundCommands({
    scheduling,
    statistics,
    transaction,
    encounterLock: encounterMutationLock,
  });
  const fixtureTieCommands = createFixtureTieCommands({
    scheduling,
    statistics,
    transaction,
    rebuildTransaction,
  });
  const sanctions = createSanctions(
    { authorization, transaction, rebuildTransaction, clock, ids },
    { writer: activityFeed.notifications.writer, competitions, teams, scheduling, statistics },
  );

  return {
    activityFeed,
    encounterOpenSelection,
    encounterReads,
    fixtureTieCommands,
    gameData,
    listCompetitionDisputes,
    officialSelection,
    publicPortal,
    recalculateRescheduledCandidates: new RecalculateRescheduledCandidates({
      feed: scheduling.scheduleChangeApplications,
      recalculate: results.recalculateEncounterCandidates,
      candidates: candidateNotices,
      clock,
    }),
    results,
    runConfirmationExpiry: new RunConfirmationExpiry({
      selections: results.selections,
      expire: officialSelection.expire,
      clock,
      resolveSystemActor: () => findProvisionedSystemActor(pool, input.resultsSystemActorId),
    }),
    runUpcomingMatchReminders: new RunUpcomingMatchReminders({
      encounters: scheduling.encounterWindow,
      officialMatches: scheduling.officialMatches,
      recorded: activityFeed.notifications.activities,
      writer: activityFeed.notifications.writer,
      readers: { competitions: competitions.repository, teams: teams.repositories.teams },
      transaction,
      clock,
      windowMinutes: DEFAULT_UPCOMING_MATCH_WINDOW_MINUTES,
      resolveSystemActor: () => findProvisionedSystemActor(pool, input.schedulingSystemActorId),
    }),
    runScheduleChangeExpiry: new RunScheduleChangeExpiry({
      feed: scheduling.scheduleChangeExpiryFeed,
      expire: activityFeed.commands.expireScheduleChangeProposal,
      clock,
      resolveSystemActor: () => findProvisionedSystemActor(pool, input.schedulingSystemActorId),
    }),
    sanctions,
    scheduling,
    statistics,
    swissRoundCommands,
    voidOfficialResultAndUnproject,
  };
}
