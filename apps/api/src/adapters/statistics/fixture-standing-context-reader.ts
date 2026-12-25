import type { OfficialResultReaderPort } from "@futrob/results";
import {
  isSwissRoundSettled,
  swissByeTeam,
  swissPointsPerBye,
  swissRoundProgress,
  swissRounds,
  type CompetitionFixtureSourcePort,
  type FixturePlan,
  type FixturePlanRepository,
} from "@futrob/scheduling";
import type {
  CompetitionStandingContext,
  CompetitionStandingContextReaderPort,
  CompetitionSwissStandingContext,
} from "@futrob/statistics";
import type { CompetitionId, EncounterId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import { currentPlanOf, standingStructureOf } from "./fixture-standing-structure-reader.ts";

/**
 * Table structure and Swiss context from one read of the current plan, plus the approved results
 * for a Swiss one; nothing here is persisted (ADR-0027).
 */
export class FixtureStandingContextReader implements CompetitionStandingContextReaderPort {
  constructor(
    private readonly deps: {
      readonly fixturePlans: Pick<FixturePlanRepository, "listActive">;
      readonly results: Pick<OfficialResultReaderPort, "listScoresByCompetition">;
      readonly source: CompetitionFixtureSourcePort;
    },
  ) {}

  async find(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<CompetitionStandingContext> {
    const plans = await this.deps.fixturePlans.listActive(organizationId, competitionId);
    const current = currentPlanOf(plans);
    if (!current) return { structure: null, swiss: null };
    return {
      structure: standingStructureOf(current),
      swiss: await this.swissContextOf(current, organizationId, competitionId),
    };
  }

  private async swissContextOf(
    current: FixturePlan,
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<CompetitionSwissStandingContext | null> {
    if (current.format !== "swiss") return null;
    const source = await this.deps.source.load({ organizationId, competitionId });
    if (!source) return null;
    // Only approved results come back by default.
    const results = await this.deps.results.listScoresByCompetition(competitionId, organizationId);
    const approved = new Set<EncounterId>(results.map((result) => result.encounterId));

    const opponentsByTeam = new Map<TeamId, TeamId[]>();
    const byesByTeam = new Map<TeamId, number>();
    const addOpponent = (teamId: TeamId, rival: TeamId) =>
      opponentsByTeam.set(teamId, [...(opponentsByTeam.get(teamId) ?? []), rival]);
    const isApproved = (encounterId: EncounterId) => approved.has(encounterId);
    for (const round of swissRounds(current)) {
      // Crediting a rest while the round is played would put a Team that just lost above its rivals.
      const creditsByes = isSwissRoundSettled(round, isApproved);
      for (const encounter of round.encounters) {
        const byeTeam = swissByeTeam(encounter);
        if (byeTeam) {
          if (creditsByes) byesByTeam.set(byeTeam, (byesByTeam.get(byeTeam) ?? 0) + 1);
          continue;
        }
        const { home, away } = encounter;
        if (home.kind !== "team" || away.kind !== "team" || !approved.has(encounter.id)) continue;
        addOpponent(home.teamId, away.teamId);
        addOpponent(away.teamId, home.teamId);
      }
    }

    return {
      seed: current.seed,
      opponentsByTeam,
      byesByTeam,
      withdrawnTeamIds: current.withdrawnTeamIds ?? [],
      pointsPerBye: swissPointsPerBye({
        standingPoints: source.standingPoints,
        officialMatchCount: source.officialMatchCounts.regular,
        resolutionMode: source.resolutionModes.regular,
      }),
      ...swissRoundProgress(current, isApproved),
    };
  }
}
