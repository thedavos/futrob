import {
  AssociateEncounterCandidatesUseCase,
  ExpireConfirmationWindowUseCase,
  ConfirmOfficialSelectionUseCase,
  GetOfficialSelectionUseCase,
  ListCompetitionDisputesUseCase,
  ListEncounterCandidatesUseCase,
  OpenMatchDisputeUseCase,
  ProposeAlternativeOfficialSelectionUseCase,
  InvalidateEncounterCandidatesUseCase,
  RecalculateEncounterCandidatesUseCase,
  RecordAdministrativeOfficialResultUseCase,
  RejectOfficialSelectionUseCase,
  ResolveMatchDisputeUseCase,
  ReviewMatchDisputeUseCase,
  SelectOfficialMatchesUseCase,
  VoidOfficialResultUseCase,
  CancelOpenSelectionUseCase,
  type AdministrativeOriginReaderPort,
  type SeriesResolutionReaderPort,
  type EncounterCandidateAssociationRepository,
  type EncounterReaderPort,
  type EncounterSummaryReaderPort,
  type OfficialMatchSelectionRepository,
  type OfficialResultReaderPort,
  type OfficialResultRepository,
  type ProviderMatchReaderPort,
  type SelectionDisputeReaderPort,
  type TeamRepresentationPort,
} from "@futrob/results";
import type {
  AuthorizationBatchPort,
  AuthorizationPort,
  ClockPort,
  EventPublisherPort,
  IdGeneratorPort,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import {
  InMemoryOfficialMatchSelectionRepository,
  InMemoryOfficialResultRepository,
  PostgresOfficialMatchSelectionRepository,
  PostgresOfficialResultRepository,
} from "@/adapters/results/official-result.repository.ts";
import {
  InMemoryEncounterCandidateAssociationRepository,
  PostgresEncounterCandidateAssociationRepository,
} from "@/adapters/results/encounter-candidate-association.repository.ts";
import { CryptoIdGenerator, SystemClock } from "@/adapters/organizations/crypto-ports.ts";
import { NodeSelectionCommandDigest } from "@/adapters/results/selection-command-digest.ts";
import { EncounterOfficialStateReader } from "@/adapters/results/encounter-official-state.reader.ts";

export function createResultsModule(input: {
  readonly pool: Pool | undefined;
  readonly authorization: AuthorizationPort & AuthorizationBatchPort;
  readonly eventPublisher: EventPublisherPort;
  readonly encounterReader: EncounterReaderPort;
  readonly encounterSummaries: EncounterSummaryReaderPort;
  readonly providerMatches: ProviderMatchReaderPort;
  readonly teamRepresentation: TeamRepresentationPort;
  /** Reschedules and sanctions an administrative result may carry out (#356). */
  readonly administrativeOrigins: AdministrativeOriginReaderPort;
  /** Series rule the bracket advances an Encounter with, to judge an administrative winner. */
  readonly seriesResolution: SeriesResolutionReaderPort;
  readonly results?: OfficialResultRepository;
  readonly selections?: OfficialMatchSelectionRepository & SelectionDisputeReaderPort;
  readonly associations?: EncounterCandidateAssociationRepository;
  readonly clock?: ClockPort;
  readonly ids?: IdGeneratorPort;
  /** Signs a selection cancelled without an organizer behind the change. */
}) {
  const clock = input.clock ?? new SystemClock();
  const ids = input.ids ?? new CryptoIdGenerator();
  const selections: OfficialMatchSelectionRepository & SelectionDisputeReaderPort =
    input.selections ??
    (input.pool
      ? new PostgresOfficialMatchSelectionRepository(input.pool)
      : new InMemoryOfficialMatchSelectionRepository());
  const results: OfficialResultRepository =
    input.results ??
    (input.pool
      ? new PostgresOfficialResultRepository(input.pool)
      : new InMemoryOfficialResultRepository());
  const associations: EncounterCandidateAssociationRepository =
    input.associations ??
    (input.pool
      ? new PostgresEncounterCandidateAssociationRepository(input.pool)
      : new InMemoryEncounterCandidateAssociationRepository());

  const officialResultReader: OfficialResultReaderPort = {
    getApprovedByEncounter: (encounterId) => results.findApprovedByEncounter(encounterId),
    getLatestByEncounter: (encounterId) => results.findLatestByEncounter(encounterId),
    getById: (officialResultId) => results.findById(officialResultId),
    listByCompetition: (competitionId, organizationId) =>
      results.listByCompetition(competitionId, organizationId),
    listScoresByCompetition: (competitionId, organizationId, options) =>
      results.listScoresByCompetition(competitionId, organizationId, options),
    listScoresByEncounters: (competitionId, encounterIds, organizationId) =>
      results.listScoresByEncounters
        ? results.listScoresByEncounters(competitionId, encounterIds, organizationId)
        : results.listScoresByCompetition(competitionId, organizationId),
  };

  const selectionDeps = {
    commandDigest: new NodeSelectionCommandDigest(),
    encounterReader: input.encounterReader,
    selections,
    results,
    associations,
    eventPublisher: input.eventPublisher,
    authorization: input.authorization,
    ids,
    clock,
  };
  const partyDeps = { teamRepresentation: input.teamRepresentation };

  return {
    selections,
    results,
    associations,
    officialResultReader,
    officialStateReader: new EncounterOfficialStateReader({
      pool: input.pool,
      results,
      selections,
    }),
    expireConfirmationWindow: new ExpireConfirmationWindowUseCase({ selections, clock, ids }),
    listEncounterCandidates: new ListEncounterCandidatesUseCase({
      encounterReader: input.encounterReader,
      providerMatches: input.providerMatches,
      authorization: input.authorization,
    }),
    associateEncounterCandidates: new AssociateEncounterCandidatesUseCase({
      encounterReader: input.encounterReader,
      providerMatches: input.providerMatches,
      associations,
      clock,
    }),
    invalidateEncounterCandidates: new InvalidateEncounterCandidatesUseCase({
      associations,
      clock,
    }),
    recalculateEncounterCandidates: new RecalculateEncounterCandidatesUseCase({
      encounterReader: input.encounterReader,
      providerMatches: input.providerMatches,
      associations,
      clock,
    }),
    selectOfficialMatches: new SelectOfficialMatchesUseCase({
      ...selectionDeps,
      ...partyDeps,
      providerMatches: input.providerMatches,
    }),
    confirmOfficialSelection: new ConfirmOfficialSelectionUseCase({
      ...selectionDeps,
      ...partyDeps,
      providerMatches: input.providerMatches,
    }),
    rejectOfficialSelection: new RejectOfficialSelectionUseCase({ ...selectionDeps, ...partyDeps }),
    proposeAlternativeOfficialSelection: new ProposeAlternativeOfficialSelectionUseCase({
      ...selectionDeps,
      ...partyDeps,
      providerMatches: input.providerMatches,
    }),
    openMatchDispute: new OpenMatchDisputeUseCase({ ...selectionDeps, ...partyDeps }),
    reviewMatchDispute: new ReviewMatchDisputeUseCase(selectionDeps),
    resolveMatchDispute: new ResolveMatchDisputeUseCase({
      ...selectionDeps,
      providerMatches: input.providerMatches,
    }),
    recordAdministrativeOfficialResult: new RecordAdministrativeOfficialResultUseCase({
      ...selectionDeps,
      providerMatches: input.providerMatches,
      administrativeOrigins: input.administrativeOrigins,
      seriesResolution: input.seriesResolution,
    }),
    getOfficialSelection: new GetOfficialSelectionUseCase({ ...selectionDeps, ...partyDeps }),
    listCompetitionDisputes: new ListCompetitionDisputesUseCase({
      disputes: selections,
      encounters: input.encounterSummaries,
      authorization: input.authorization,
    }),
    cancelOpenSelection: new CancelOpenSelectionUseCase({
      selections,
      ids,
      clock,
    }),
    voidOfficialResult: new VoidOfficialResultUseCase({
      results,
      selections,
      eventPublisher: input.eventPublisher,
      authorization: input.authorization,
      ids,
      clock,
    }),
  };
}

export type ResultsModule = ReturnType<typeof createResultsModule>;
