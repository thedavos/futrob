import type {
  CompetitionMatchRules,
  CompetitionRankingEligibility,
  CompetitionRules,
} from "@futrob/competitions";
import { asCompetitionId } from "@futrob/shared-kernel";

export interface CompetitionRulesRow {
  competition_id: string;
  version: number;
  regular_stage: CompetitionMatchRules | null;
  knockout_stage: CompetitionMatchRules | null;
  away_goals_enabled?: boolean;
  max_roster_size: number | null;
  ranking_minimum_matches?: number | null;
  ranking_minimum_team_minutes_ratio?: number | null;
  created_at: Date | string;
}

export function rehydrateRules(row: CompetitionRulesRow): CompetitionRules {
  return {
    competitionId: asCompetitionId(row.competition_id),
    version: Number(row.version),
    regularStage: row.regular_stage ?? null,
    knockoutStage: row.knockout_stage ?? null,
    awayGoalsEnabled: false,
    maxRosterSize: row.max_roster_size ?? null,
    rankingEligibility: rehydrateRankingEligibility(row),
    createdAt: new Date(row.created_at),
  };
}

function rehydrateRankingEligibility(
  row: CompetitionRulesRow,
): CompetitionRankingEligibility | null {
  if (row.ranking_minimum_matches == null || row.ranking_minimum_team_minutes_ratio == null) {
    return null;
  }
  return {
    minimumMatches: Number(row.ranking_minimum_matches),
    minimumTeamMinutesRatio: Number(row.ranking_minimum_team_minutes_ratio),
  };
}
