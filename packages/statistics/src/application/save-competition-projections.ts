import type { EncounterReaderPort } from "@futrob/results";
import type { ClockPort, CompetitionId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { PlayerMatchContribution } from "../domain/entities/player-match-contribution.ts";
import type { TeamMatchContribution } from "../domain/entities/team-match-contribution.ts";
import type { CompetitionMatchRulesReaderPort } from "../domain/ports/competition-match-rules-reader.port.ts";
import type { CompetitionPointDeductionReaderPort } from "../domain/ports/competition-point-deduction-reader.port.ts";
import type { CompetitionStandingSnapshotRepository } from "../domain/ports/competition-standing-snapshot.repository.ts";
import type { CompetitionStandingStructureReaderPort } from "../domain/ports/competition-standing-structure-reader.port.ts";
import type { EncounterStageReaderPort } from "../domain/ports/encounter-stage-reader.port.ts";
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

/** One player's matched contributions: in the competition, and across all competitions. */
export interface PlayerAggregateSource {
  readonly playerProfileId: string;
  readonly competitionContributions: readonly PlayerMatchContribution[];
  readonly personalContributions: readonly PlayerMatchContribution[];
}

/**
 * Stores each player's competition and personal aggregates, or removes them when no matched
 * contribution is left in that scope (#359). Each scope is judged on its own contributions, so
 * a void in one competition never touches what another competition adds to the personal row.
 * All players are written with one statement per table and change (#403).
 */
export async function savePlayerAggregates(
  deps: {
    readonly competitionStats: PlayerCompetitionStatsRepository;
    readonly personalStats: PlayerPersonalStatsRepository;
  },
  input: {
    readonly competitionId: CompetitionId;
    readonly organizationId: OrganizationId;
    readonly players: readonly PlayerAggregateSource[];
    readonly updatedAt: Date;
  },
): Promise<void> {
  const { competitionId, updatedAt } = input;
  const withoutCompetition = input.players.filter(
    (player) => player.competitionContributions.length === 0,
  );
  const withoutPersonal = input.players.filter(
    (player) => player.personalContributions.length === 0,
  );
  await deps.competitionStats.deleteByPlayersAndCompetition(
    withoutCompetition.map((player) => player.playerProfileId),
    competitionId,
  );
  await deps.competitionStats.upsertMany(
    input.players
      .filter((player) => player.competitionContributions.length > 0)
      .map((player) => ({
        playerProfileId: player.playerProfileId,
        competitionId,
        organizationId: input.organizationId,
        ...aggregatePlayerContributions(player.competitionContributions),
        updatedAt,
      })),
  );
  await deps.personalStats.deleteByPlayerProfiles(
    withoutPersonal.map((player) => player.playerProfileId),
  );
  await deps.personalStats.upsertMany(
    input.players
      .filter((player) => player.personalContributions.length > 0)
      .map((player) => ({
        playerProfileId: player.playerProfileId,
        ...aggregatePlayerContributions(player.personalContributions),
        updatedAt,
      })),
  );
}

/**
 * Stores a Team's competition aggregate, or removes it when no matched contribution is left.
 * An administrative slot counts as a match played without metrics (#356).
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
  if (input.contributions.length === 0) {
    await deps.teamCompetitionStats.deleteByTeamAndCompetition(input.teamId, input.competitionId);
    return;
  }
  await deps.teamCompetitionStats.upsert({
    teamId: input.teamId,
    competitionId: input.competitionId,
    organizationId: input.organizationId,
    ...aggregateTeamContributions(input.contributions),
    updatedAt: input.updatedAt,
  });
}

export interface SaveCompetitionStandingsDependencies {
  readonly standings: CompetitionStandingSnapshotRepository;
  readonly matchRules: CompetitionMatchRulesReaderPort;
  readonly encounterReader?: EncounterReaderPort;
  /** Stages of many Encounters in one read; absent falls back to `encounterReader` (#403). */
  readonly encounterStages?: EncounterStageReaderPort;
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
      encounterStages: deps.encounterStages,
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
