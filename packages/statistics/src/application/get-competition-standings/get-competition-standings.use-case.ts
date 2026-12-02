import type {
  ActorId,
  AuthorizationPort,
  ClockPort,
  CompetitionId,
  OrganizationId,
} from "@futrob/shared-kernel";
import { StatisticsAuthorizationForbidden } from "../../domain/errors/statistics.errors.ts";
import type { CompetitionStandingSnapshotRepository } from "../../domain/ports/competition-standing-snapshot.repository.ts";
import type { CompetitionStandingStructureReaderPort } from "../../domain/ports/competition-standing-structure-reader.port.ts";
import type { CompetitionSwissStandingReaderPort } from "../../domain/ports/competition-swiss-standing-reader.port.ts";
import {
  composeCompetitionStandings,
  type CompetitionStandings,
} from "../../domain/policies/compose-competition-standings.ts";
import { STATISTICS_PERMISSION } from "../../domain/policies/statistics-permissions.ts";

export type { CompetitionStandings };

export interface GetCompetitionStandingsInput {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
}

export interface GetCompetitionStandingsDependencies {
  readonly standings: CompetitionStandingSnapshotRepository;
  readonly structure: CompetitionStandingStructureReaderPort;
  readonly swissStandings: CompetitionSwissStandingReaderPort;
  readonly authorization: AuthorizationPort;
  readonly clock: ClockPort;
}

export class GetCompetitionStandingsUseCase {
  constructor(private readonly deps: GetCompetitionStandingsDependencies) {}

  async execute(input: GetCompetitionStandingsInput): Promise<CompetitionStandings | null> {
    const decision = await this.deps.authorization.decide({
      actorId: input.actorId,
      permission: STATISTICS_PERMISSION.read,
      scope: {
        organizationId: input.organizationId,
        competitionId: input.competitionId,
      },
    });
    if (!decision.allowed) {
      throw new StatisticsAuthorizationForbidden({
        code: "statistics.read_forbidden",
        message: "The actor cannot read competition statistics",
      });
    }
    const [snapshot, structure, swiss] = await Promise.all([
      this.deps.standings.findByCompetition(input.competitionId),
      this.deps.structure.find(input.organizationId, input.competitionId),
      this.deps.swissStandings.find(input.organizationId, input.competitionId),
    ]);
    return composeCompetitionStandings({
      competitionId: input.competitionId,
      organizationId: input.organizationId,
      // The snapshot is keyed by competition alone; a mismatched tenant is treated as absent.
      snapshot: snapshot?.organizationId === input.organizationId ? snapshot : null,
      structure,
      swiss,
      now: this.deps.clock.now(),
    });
  }
}
