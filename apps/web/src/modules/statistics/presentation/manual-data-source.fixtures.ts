import type {
  GetCompetitionRankingsResponse,
  PlayerPersonalStatsDto,
  StatisticsDataMetricDto,
  StatisticsDataSourceDto,
} from "@futrob/api-contracts";
import { rankingsFixture } from "./competition-rankings/competition-rankings.fixtures.ts";
import { playerCompetitionStatsFixture } from "./player-competition-stats.fixtures.ts";
import {
  TEAM_PERFORMANCE_ROWS,
  teamPerformanceRankingFixture,
} from "./team-performance/team-performance.fixtures.ts";

/** What a competition with player statistics typed in by hand cannot measure. */
const MANUAL_UNAVAILABLE: StatisticsDataMetricDto[] = [
  "minutes",
  "shots",
  "passAttempts",
  "passesMade",
  "tackleAttempts",
  "tacklesMade",
  "saves",
  "mvpAwards",
  "rating",
];

export const manualDataSource: StatisticsDataSourceDto = {
  resultSource: "manual",
  unavailableMetrics: MANUAL_UNAVAILABLE,
};

/** The API still sends `minutes: 0` on every row and keeps the kinds it cannot fill, empty. */
export const manualRankingsFixture: GetCompetitionRankingsResponse = {
  rankings: rankingsFixture.rankings.map((ranking) => ({
    ...ranking,
    rows:
      ranking.kind === "scorer" || ranking.kind === "assister"
        ? ranking.rows.map((row) => ({ ...row, minutes: 0 }))
        : [],
  })),
  dataSource: { ...manualDataSource, unavailableKinds: ["rating", "mvp", "goalkeeper"] },
};

/** Unmeasured totals travel as `0` and their rates as `null`. */
export function manualPlayerStatsFixture(): PlayerPersonalStatsDto {
  return {
    ...playerCompetitionStatsFixture({
      minutes: 0,
      totals: {
        shots: 0,
        passAttempts: 0,
        passesMade: 0,
        tackleAttempts: 0,
        tacklesMade: 0,
        mvpAwards: 0,
      },
      averages: {
        shots: null,
        passAttempts: null,
        passesMade: null,
        tackleAttempts: null,
        tacklesMade: null,
        saves: null,
        mvpAwards: null,
        rating: null,
      },
    }),
    unavailableMetrics: MANUAL_UNAVAILABLE,
  };
}

/** Without shots no team gets an index. */
export const manualPerformanceRankingFixture = teamPerformanceRankingFixture({
  rows: TEAM_PERFORMANCE_ROWS.slice(0, 3).map((row) => ({
    ...row,
    position: null,
    status: "incomplete" as const,
    score: null,
    components: { ...row.components, offensiveEfficiency: null, defensiveEfficiency: null },
    missing: ["offensiveEfficiency" as const, "defensiveEfficiency" as const],
    coverage: {
      ...row.coverage,
      attackingMatches: 0,
      defendingMatches: 0,
      reason: "missing_components" as const,
    },
    evidence: { ...row.evidence, shotsFor: null, shotsAgainst: null },
  })),
});
