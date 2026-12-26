export type { ExternalClub } from "./domain/entities/external-club.ts";
export type {
  ProviderMatch,
  ProviderMatchTeam,
  ProviderPlayerMatchStats,
} from "./domain/entities/provider-match.ts";
export type {
  RawObservationIngestionContext,
  RawProviderObservation,
  ProviderResourceType,
} from "./domain/entities/raw-provider-observation.ts";
export type {
  ProviderSyncJob,
  ActiveProviderSyncJob,
  QueuedProviderSyncJob,
  RetryScheduledProviderSyncJob,
  RunningProviderSyncJob,
  SucceededProviderSyncJob,
  DeadProviderSyncJob,
} from "./domain/entities/provider-sync-job.ts";
export type {
  ProviderHealthEvent,
  ProviderHealthOutcome,
  ProviderHealthSnapshot,
} from "./domain/entities/provider-health.ts";
export { providerSyncDedupeKey } from "./domain/entities/provider-sync-job.ts";
export {
  PROVIDER_SYNC_DUE_ENQUEUE_LIMIT,
  PROVIDER_SYNC_DUE_SCAN_LIMIT,
  PROVIDER_SYNC_ENQUEUE_COOLDOWN_MS,
  PROVIDER_SYNC_MATCH_TYPES,
  PROVIDER_SYNC_MAX_RESULT_COUNT,
  providerSyncStillCovered,
} from "./domain/policies/provider-sync-enqueue-coverage.ts";
export {
  PROVIDER_SYNC_MANUAL_COOLDOWN_MS,
  summarizeProviderSync,
  type ProviderSyncSummary,
} from "./domain/policies/provider-sync-summary.ts";

export type { GameDataProviderKey } from "./domain/value-objects/provider-key.ts";
export { isGameDataProviderKey } from "./domain/value-objects/provider-key.ts";
export type { ExternalReference } from "./domain/value-objects/external-reference.ts";
export { externalReferenceKey } from "./domain/value-objects/external-reference.ts";

export {
  ProviderHttpFailed,
  ProviderTimeout,
  ProviderNetworkError,
  ProviderSchemaError,
  ExternalClubNotFound,
  UnsupportedGameDataOperation,
  ProviderNotImplemented,
  ProviderUnavailable,
  ProviderRefreshInProgress,
  type ProviderTransportError,
  type ProviderError,
} from "./domain/errors/provider.errors.ts";
export {
  isProviderOutage,
  isRetryableProviderError,
  providerHealthOutcome,
  providerRetryDelayMs,
  providerSyncRetryDelayMs,
} from "./domain/policies/classify-provider-failure.ts";

export type {
  GameDataProviderPort,
  GameDataProviderCapabilities,
  GetExternalClubInput,
  GetRecentMatchesInput,
  SearchExternalClubsInput,
} from "./domain/ports/game-data-provider.port.ts";
export type { GameDataProviderRegistryPort } from "./domain/ports/game-data-provider-registry.port.ts";
export type { ProviderMatchRepository } from "./domain/ports/provider-match.repository.ts";
export type { RawObservationRepository } from "./domain/ports/raw-observation.repository.ts";
export type { RawObservationRetentionRepository } from "./domain/ports/raw-observation-retention.repository.ts";
export type {
  RawObservationArchiveContent,
  RawObservationArchivePort,
  RawObservationArchiveReceipt,
} from "./domain/ports/raw-observation-archive.port.ts";
export {
  RawObservationArchiveCorrupted,
  RawObservationArchiveUnavailable,
  type RawObservationArchiveError,
} from "./domain/errors/raw-observation-archive.errors.ts";
export type { ProviderSyncJobRepository } from "./domain/ports/provider-sync-job.repository.ts";
export type {
  DueProviderSyncTarget,
  DueProviderSyncTargetFeed,
} from "./domain/ports/due-provider-sync-target.feed.ts";
export type { AutomaticProviderSyncAccessPort } from "./domain/ports/automatic-provider-sync-access.port.ts";
export type {
  ProviderSyncCompletionFailure,
  ProviderSyncCompletionPort,
  ProviderSyncMatchTarget,
} from "./domain/ports/provider-sync-completion.port.ts";
export {
  ProviderSyncIngestionLeaseLost,
  ProviderSyncQuotaExhausted,
} from "./domain/errors/provider-sync-job.errors.ts";
export type { ProviderSyncQuotaPort } from "./domain/ports/provider-sync-quota.port.ts";
export type { ProviderHealthPort } from "./domain/ports/provider-health.port.ts";
export type {
  ProviderMatchIngestionPort,
  ProviderMatchObservationDraft,
  IngestedProviderMatches,
} from "./domain/ports/provider-match-ingestion.port.ts";
export type { ProviderMatchIngestionRegistryPort } from "./domain/ports/provider-match-ingestion-registry.port.ts";

export {
  ListMatchesBetweenClubsUseCase,
  type ListMatchesBetweenClubsInput,
} from "./application/list-matches-between-clubs/list-matches-between-clubs.use-case.ts";
export { SearchExternalClubsUseCase } from "./application/search-external-clubs/search-external-clubs.use-case.ts";
export { GetExternalClubUseCase } from "./application/get-external-club/get-external-club.use-case.ts";
export { GetRecentProviderMatchesUseCase } from "./application/get-recent-provider-matches/get-recent-provider-matches.use-case.ts";
export {
  ListPlayerRecentProviderMatchesUseCase,
  type ListPlayerRecentProviderMatchesInput,
  type PlayerRecentMatchClub,
  type PlayerRecentMatchIdentity,
  type PlayerRecentMatchesResult,
  type PlayerRecentProviderMatch,
} from "./application/list-player-recent-provider-matches/list-player-recent-provider-matches.use-case.ts";
export {
  GetPlayerGameProfileUseCase,
  type GetPlayerGameProfileInput,
  type PlayerGameProfilePeriod,
  type PlayerGameProfileResult,
  type PlayerProfileMatch,
} from "./application/get-player-game-profile/get-player-game-profile.use-case.ts";
export type {
  AttributeCategory,
  AttributeCategoryScore,
  AttributeComponent,
  AttributeComponentKey,
  PlayerGameAppearanceSample,
  PlayerGameOutcome,
} from "./domain/policies/player-attribute-overview.ts";
export { computePlayerAttributeOverview } from "./domain/policies/player-attribute-overview.ts";
export { playerPitchRole, type PlayerPitchRole } from "./domain/policies/player-pitch-role.ts";
export type {
  PlayerEvolutionPoint,
  PlayerGameProfile,
  PlayerGameStatBlock,
  PlayerIdentity,
  PlayerPositionStatBlock,
  PlayerTeamStatBlock,
} from "./domain/policies/player-game-profile.ts";
export { buildPlayerGameProfile } from "./domain/policies/player-game-profile.ts";
export {
  GetPlayerRecentProviderMatchUseCase,
  type GetPlayerRecentProviderMatchInput,
  type PlayerRecentProviderMatchResult,
} from "./application/get-player-recent-provider-match/get-player-recent-provider-match.use-case.ts";
export { SyncRecentProviderMatchesUseCase } from "./application/sync-recent-provider-matches/sync-recent-provider-matches.use-case.ts";
export {
  ArchiveRawProviderObservationsUseCase,
  RAW_OBSERVATION_RETENTION_DAYS,
  type ArchiveRawProviderObservationsResult,
} from "./application/archive-raw-provider-observations/archive-raw-provider-observations.use-case.ts";
export {
  EnqueueProviderSyncJobUseCase,
  type EnqueueProviderSyncJobInput,
} from "./application/enqueue-provider-sync-job/enqueue-provider-sync-job.use-case.ts";
export {
  EnqueueDueProviderSyncsUseCase,
  type EnqueueDueProviderSyncsResult,
  type EnqueuedProviderSyncJobRef,
} from "./application/enqueue-due-provider-syncs/enqueue-due-provider-syncs.use-case.ts";
export {
  RequestProviderSyncUseCase,
  type ProviderSyncTarget,
  type RequestedProviderSync,
} from "./application/request-provider-sync/request-provider-sync.use-case.ts";
export { GetProviderSyncStatusUseCase } from "./application/get-provider-sync-status/get-provider-sync-status.use-case.ts";
export { ExecuteProviderSyncJobUseCase } from "./application/execute-provider-sync-job/execute-provider-sync-job.use-case.ts";
export { GetProviderHealthUseCase } from "./application/get-provider-health/get-provider-health.use-case.ts";
export {
  manualCaptureToProviderMatch,
  type ManualMatchCapture,
  type ManualMatchTeam,
  type ManualPlayerLine,
} from "./domain/entities/manual-match-capture.ts";
export {
  EncounterResultSourceNotManual,
  ManualCaptureEncounterNotFound,
  ManualCaptureForbidden,
  ManualCaptureInvalidPlayer,
  ManualCaptureInvalidScore,
  ManualCaptureInvalidSlots,
  ManualCaptureInvalidStats,
  ManualCaptureInvalidTotals,
  ManualCaptureSlotNotStarted,
  ManualPlayerStatsDisabled,
  type CaptureManualMatchesError,
  type ManualCaptureAccessError,
  type ManualCaptureInputError,
} from "./domain/errors/manual-capture.errors.ts";
export {
  MANUAL_CAPTURE_MAX_GOALS,
  type ManualSlotInput,
} from "./domain/policies/manual-capture.ts";
export type { ManualMatchCaptureRepository } from "./domain/ports/manual-match-capture.repository.ts";
export type {
  ManualCaptureAuthorityPort,
  ManualCaptureEncounter,
  ManualCaptureEncounterReader,
  ManualCapturePlayer,
  ManualCaptureRosterReader,
} from "./domain/ports/manual-capture-context.port.ts";
export {
  CaptureManualMatchesUseCase,
  type CaptureManualMatchesInput,
} from "./application/capture-manual-matches/capture-manual-matches.use-case.ts";
export {
  ListManualCapturesUseCase,
  type ManualCapturesView,
} from "./application/list-manual-captures/list-manual-captures.use-case.ts";
