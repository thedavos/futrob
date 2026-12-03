import type { EncounterReaderPort } from "@futrob/results";
import type { ClockPort, CompetitionId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { PlayerMatchContribution } from "../domain/entities/player-match-contribution.ts";
import {
  isProviderContribution,
  type TeamMatchContribution,
} from "../domain/entities/team-match-contribution.ts";
import type { CompetitionMatchRulesReaderPort } from "../domain/ports/competition-match-rules-reader.port.ts";
import type { CompetitionPointDeductionReaderPort } from "../domain/ports/competition-point-deduction-reader.port.ts";
import type { CompetitionStandingSnapshotRepository } from "../domain/ports/competition-standing-snapshot.repository.ts";
import type { CompetitionStandingStructureReaderPort } from "../domain/ports/competition-standing-structure-reader.port.ts";
import type { PlayerCompetitionStatsRepository } from "../domain/ports/player-competition-stats.repository.ts";
import type { PlayerPersonalStatsRepository } from "../domain/ports/player-personal-stats.repository.ts";
import type { TeamCompetitionStatsRepository } from "../domain/ports/team-competition-stats.repository.ts";
import { aggregatePlayerContributions } from "../domain/policies/aggregate-player-contributions.ts";
import { aggregateTeamContributions } from "../domain/policies/aggregate-team-contributions.ts";
import {
  buildCompetitionStandings,
  DEFAULT_COMPETITION_MATCH_POINTS,
} from "../domain/policies/build-competition-standings.ts";
import { loadPointsRulesByEncounter } from "./load-points-rules-by-encounter.ts";

/**
 * Stores a player's competition and personal aggregates, or removes them when no matched
 * contribution is left in that scope (#359). Each scope is judged on its own contributions, so
 * a void in one competition never touches what another competition adds to the personal row.
 */
export async function savePlayerAggregates(
  deps: {
    readonly competitionStats: PlayerCompetitionStatsRepository;
    readonly personalStats: PlayerPersonalStatsRepository;
  },
  input: {
    readonly playerProfileId: string;
    readonly competitionId: CompetitionId;
    readonly organizationId: OrganizationId;
    readonly competitionContributions: readonly PlayerMatchContribution[];
    readonly personalContributions: readonly PlayerMatchContribution[];
    readonly updatedAt: Date;
  },
): Promise<void> {
  const { playerProfileId, competitionId, updatedAt } = input;
  if (input.competitionContributions.length === 0) {
    await deps.competitionStats.deleteByPlayerAndCompetition(playerProfileId, competitionId);
  } else {
    await deps.competitionStats.upsert({
      playerProfileId,
      competitionId,
      organizationId: input.organizationId,
      ...aggregatePlayerContributions(input.competitionContributions),
      updatedAt,
    });
  }
  if (input.personalContributions.length === 0) {
    await deps.personalStats.deleteByPlayerProfile(playerProfileId);
  } else {
    await deps.personalStats.upsert({
      playerProfileId,
      ...aggregatePlayerContributions(input.personalContributions),
      updatedAt,
    });
  }
}

/**
 * Stores a Team's competition aggregate, or removes it when no matched provider contribution is
 * left. Administrative slots count for the table but carry no metrics, so a Team with walkovers
 * only has no aggregate (#356).
 */
export async function saveTeamAggregate(
  deps: { readonly teamCompetitionStats: TeamCompetitionStatsRepository },
  input: {
    readonly teamId: TeamId;
    readonly competitionId: CompetitionId;
    readonly organizationId: OrganizationId;
    readonly contributions: readonly TeamMatchContribution[];
    readonly updatedAt: Date;
  },
): Promise<void> {
  const metrics = input.contributions.filter(isProviderContribution);
  if (metrics.length === 0) {
    await deps.teamCompetitionStats.deleteByTeamAndCompetition(input.teamId, input.competitionId);
    return;
  }
  await deps.teamCompetitionStats.upsert({
    teamId: input.teamId,
    competitionId: input.competitionId,
    organizationId: input.organizationId,
    ...aggregateTeamContributions(metrics),
    updatedAt: input.updatedAt,
  });
}

export interface SaveCompetitionStandingsDependencies {
  readonly standings: CompetitionStandingSnapshotRepository;
  readonly matchRules: CompetitionMatchRulesReaderPort;
  readonly encounterReader?: EncounterReaderPort;
  /** Active sanction deductions (ADR-0028); absent means none. */
  readonly pointDeductions?: CompetitionPointDeductionReaderPort;
  /** Tables of the current fixture (#359); absent keeps one competition-wide table. */
  readonly standingStructure?: CompetitionStandingStructureReaderPort;
  readonly clock: ClockPort;
}

/**
 * The one way both the incremental projection and the full rebuild store the official tables,
 * so both converge on the same snapshot. A competition left without any table (no result in a
 * table stage and no deduction) has no snapshot.
 */
export async function saveCompetitionStandings(
  deps: SaveCompetitionStandingsDependencies,
  input: {
    readonly competitionId: CompetitionId;
    /** Tenant of the command; used when no contribution names one. */
    readonly organizationId?: OrganizationId;
    readonly contributions: readonly TeamMatchContribution[];
    readonly occurredAtBySlot: ReadonlyMap<string, Date>;
  },
): Promise<void> {
  const { competitionId, contributions } = input;
  const organizationId = contributions[0]?.organizationId ?? input.organizationId;
  if (!organizationId) {
    await deps.standings.deleteByCompetition(competitionId);
    return;
  }
  const [pointDeductions, structure, pointsByEncounter] = await Promise.all([
    deps.pointDeductions?.listActive(organizationId, competitionId) ?? [],
    deps.standingStructure?.find(organizationId, competitionId) ?? null,
    loadPointsRulesByEncounter({
      competitionId,
      contributions,
      matchRules: deps.matchRules,
      encounterReader: deps.encounterReader,
    }),
  ]);
  const snapshot = buildCompetitionStandings({
    competitionId,
    organizationId,
    contributions,
    pointsRules: DEFAULT_COMPETITION_MATCH_POINTS,
    pointsByEncounter,
    pointDeductions,
    structure,
    occurredAtBySlot: input.occurredAtBySlot,
    updatedAt: deps.clock.now(),
  });
  if (snapshot.tables.length === 0) {
    await deps.standings.deleteByCompetition(competitionId);
    return;
  }
  await deps.standings.upsert(snapshot);
}
