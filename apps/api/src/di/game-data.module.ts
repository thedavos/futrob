import type { ActorContactReader } from "@futrob/identity";
import {
  CaptureManualMatchesUseCase,
  EnqueueDueProviderSyncsUseCase,
  EnqueueProviderSyncJobUseCase,
  ExecuteProviderSyncJobUseCase,
  GetExternalClubUseCase,
  GetPlayerGameProfileUseCase,
  GetPlayerRecentProviderMatchUseCase,
  GetRecentProviderMatchesUseCase,
  GetProviderHealthUseCase,
  GetProviderSyncStatusUseCase,
  ListManualCapturesUseCase,
  ListMatchesBetweenClubsUseCase,
  ListPlayerRecentProviderMatchesUseCase,
  RequestProviderSyncUseCase,
  SearchExternalClubsUseCase,
  SyncRecentProviderMatchesUseCase,
  providerRetryDelayMs,
  providerSyncRetryDelayMs,
  type GameDataProviderPort,
  type ManualMatchCaptureRepository,
  type ProviderMatchIngestionPort,
  type ProviderMatchRepository,
  type RawObservationRepository,
  type ProviderSyncJobRepository,
  type ProviderSyncQuotaPort,
  type ProviderHealthPort,
  type AutomaticProviderSyncAccessPort,
} from "@futrob/game-data";
import type { CompetitionRepository, CompetitionResultSourceReader } from "@futrob/competitions";
import type { TeamRepresentationPort } from "@futrob/results";
import type { EncounterMutationLockPort } from "@futrob/scheduling";
import { VerifyTeamExternalClubCrestUseCase } from "@futrob/teams";
import type {
  AuthorizationPort,
  ClockPort,
  IdGeneratorPort,
  TransactionPort,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import type { SchedulingModule } from "./scheduling.module.ts";
import type { TeamsModule } from "./teams.module.ts";
import type { ResultsModule } from "./results.module.ts";
import { createDueProviderSyncTargetFeed } from "./due-provider-sync-target.feed.ts";
import { AssociateSyncedProviderMatches } from "@/application/game-data/associate-synced-provider-matches.ts";
import { EncounterProviderSyncFlow } from "@/application/game-data/encounter-provider-sync.flow.ts";
import type { CandidateNotices } from "@/application/notifications/ea-candidates-activity.ts";
import { CaptureManualCandidatesFlow } from "@/application/game-data/capture-manual-candidates.flow.ts";
import {
  ResultsManualCaptureAuthority,
  SchedulingManualCaptureEncounterReader,
  TeamsManualCaptureRosterReader,
} from "@/adapters/game-data/manual/manual-capture-context.ts";
import { InMemoryGameDataProviderRegistry } from "@/adapters/game-data/internal.ts";
import { GameDataExternalClubCrestSource } from "@/adapters/teams/external-club-crest.source.ts";
import {
  createRequestCorrelation,
  runWithPersistedJobCorrelation,
} from "@/context/request-correlation.ts";

export interface GameDataModuleDependencies {
  readonly providers: readonly GameDataProviderPort[];
  /**
   * Live, uncached club info for crest verification (#399): the response cache serves a stale
   * entry when a refresh fails, which must never become a published crest.
   */
  readonly crestClubInfo: Pick<GameDataProviderPort, "key" | "getClubInfo">;
  readonly ingestion: ProviderMatchIngestionPort;
  readonly providerMatches: ProviderMatchRepository;
  /** Results typed in for competitions with a manual source (ADR-0035). */
  readonly manualCaptures: ManualMatchCaptureRepository;
  readonly rawObservations: RawObservationRepository;
  readonly jobs: ProviderSyncJobRepository;
  readonly pool: Pool | undefined;
  readonly scheduling: Pick<SchedulingModule, "encounters" | "officialMatches" | "encounterWindow">;
  /** Tells which competitions take their results from EA (ADR-0035). */
  readonly competitions: Pick<CompetitionRepository, "findById">;
  readonly resultSources: CompetitionResultSourceReader;
  readonly teams: Pick<
    TeamsModule,
    "externalClubConnections" | "externalClubCrests" | "externalClubTeams" | "repositories"
  >;
  /** Names roster players who declared no game account. */
  readonly contacts: ActorContactReader;
  readonly results: Pick<ResultsModule, "associateEncounterCandidates">;
  /** Tells both Teams when a sync first finds EA matches for their Encounter. */
  readonly candidates: CandidateNotices;
  readonly syncQuota: ProviderSyncQuotaPort;
  readonly automaticSync: AutomaticProviderSyncAccessPort;
  /** Who speaks for a Team when capturing its result by hand. */
  readonly teamRepresentation: TeamRepresentationPort;
  readonly encounterLock: EncounterMutationLockPort;
  /** Decides who may sync an Encounter (captains, staff, organizers). */
  readonly authorization: Pick<AuthorizationPort, "decide">;
  readonly ids: IdGeneratorPort;
  readonly clock: ClockPort;
  readonly maxJobAttempts: number;
  readonly transaction: TransactionPort;
  readonly health: ProviderHealthPort;
}

export function createGameDataModule(deps: GameDataModuleDependencies) {
  const registry = new InMemoryGameDataProviderRegistry(deps.providers);

  const syncRecentProviderMatches = new SyncRecentProviderMatchesUseCase({
    ingestions: {
      get: (key) => (deps.ingestion.key === key ? deps.ingestion : null),
    },
    rawObservations: deps.rawObservations,
    matches: deps.providerMatches,
    ids: deps.ids,
    transaction: deps.transaction,
  });

  const syncCompletion = new AssociateSyncedProviderMatches({
    externalClubTeams: deps.teams.externalClubTeams,
    encounterWindow: deps.scheduling.encounterWindow,
    associateEncounterCandidates: deps.results.associateEncounterCandidates,
    candidates: deps.candidates,
  });

  const enqueueProviderSyncJob = new EnqueueProviderSyncJobUseCase({
    transaction: deps.transaction,
    quota: deps.syncQuota,
    jobs: deps.jobs,
    ids: deps.ids,
    clock: deps.clock,
    maxAttempts: deps.maxJobAttempts,
  });

  const manualCaptureDeps = {
    encounters: new SchedulingManualCaptureEncounterReader({
      encounters: deps.scheduling.encounters,
      officialMatches: deps.scheduling.officialMatches,
      competitions: deps.competitions,
      teams: deps.teams.repositories.teams,
    }),
    rosters: new TeamsManualCaptureRosterReader(
      deps.teams.repositories.rosters,
      deps.teams.repositories.accounts,
      deps.teams.repositories.profiles,
      deps.contacts,
    ),
    authority: new ResultsManualCaptureAuthority(deps.authorization, deps.teamRepresentation),
    captures: deps.manualCaptures,
  };

  return {
    /** Stores a typed-in result and makes it an eligible candidate; it approves nothing. */
    captureManualCandidates: new CaptureManualCandidatesFlow({
      capture: new CaptureManualMatchesUseCase({
        ...manualCaptureDeps,
        ids: deps.ids,
        clock: deps.clock,
      }),
      associate: deps.results.associateEncounterCandidates,
      transaction: deps.transaction,
      encounterLock: deps.encounterLock,
    }),
    listManualCaptures: new ListManualCapturesUseCase(manualCaptureDeps),
    searchExternalClubs: new SearchExternalClubsUseCase(registry),
    getExternalClub: new GetExternalClubUseCase(registry),
    /**
     * Stores the crest EA names for a team's connected club (`/clubs/info`) from the Cron batch,
     * never inside a connection request; the public team page publishes only this crest
     * (ADR-0024).
     */
    verifyTeamExternalClubCrest: new VerifyTeamExternalClubCrestUseCase({
      crests: deps.teams.externalClubCrests,
      source: new GameDataExternalClubCrestSource(deps.crestClubInfo),
      clock: deps.clock,
    }),
    getRecentProviderMatches: new GetRecentProviderMatchesUseCase(registry),
    listPlayerRecentProviderMatches: new ListPlayerRecentProviderMatchesUseCase(registry),
    getPlayerRecentProviderMatch: new GetPlayerRecentProviderMatchUseCase(registry),
    getPlayerGameProfile: new GetPlayerGameProfileUseCase(registry),
    getProviderHealth: new GetProviderHealthUseCase(deps.health),
    listMatchesBetweenClubs: new ListMatchesBetweenClubsUseCase(deps.providerMatches),
    syncRecentProviderMatches,
    /** Associates a completed sync's matches with Encounters, as each sync job does. */
    syncCompletion,
    enqueueProviderSyncJob,
    encounterProviderSync: new EncounterProviderSyncFlow({
      encounters: deps.scheduling.encounters,
      competitions: deps.competitions,
      connections: deps.teams.externalClubConnections,
      authorization: deps.authorization,
      requestSync: new RequestProviderSyncUseCase({
        jobs: deps.jobs,
        enqueue: enqueueProviderSyncJob,
        clock: deps.clock,
      }),
      syncStatus: new GetProviderSyncStatusUseCase({ jobs: deps.jobs, clock: deps.clock }),
    }),
    enqueueDueProviderSyncs: new EnqueueDueProviderSyncsUseCase({
      targets: createDueProviderSyncTargetFeed({
        pool: deps.pool,
        jobs: deps.jobs,
        encounters: deps.scheduling.encounters,
        matches: deps.scheduling.officialMatches,
        connections: deps.teams.externalClubConnections,
        resultSources: deps.resultSources,
      }),
      jobs: deps.jobs,
      enqueue: enqueueProviderSyncJob,
      automaticSync: deps.automaticSync,
      ids: deps.ids,
      clock: deps.clock,
    }),
    executeProviderSyncJob: new ExecuteProviderSyncJobUseCase({
      jobs: deps.jobs,
      completion: syncCompletion,
      sync: {
        execute: (providerKey, input, afterPersist) =>
          syncRecentProviderMatches.execute(providerKey, input, afterPersist),
      },
      ids: deps.ids,
      clock: deps.clock,
      leaseMs: 90_000,
      retryDelayMs: providerRetryDelayMs,
      completionRetryDelayMs: providerSyncRetryDelayMs,
      runClaimed: (job, operation) =>
        runWithPersistedJobCorrelation(createRequestCorrelation(job.requestId), job.id, operation),
    }),
    jobs: deps.jobs,
    registry,
  };
}

export type GameDataModule = ReturnType<typeof createGameDataModule>;
