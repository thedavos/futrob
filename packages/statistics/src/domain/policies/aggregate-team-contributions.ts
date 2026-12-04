import type { TeamAggregateStats } from "../entities/team-aggregate-stats.ts";
import {
  isProviderContribution,
  type TeamMatchContribution,
} from "../entities/team-match-contribution.ts";
import { aggregateStatContributions } from "./aggregate-contribution-stats.ts";

/**
 * Every official match counts as played, administrative ones included (#356). Metrics come
 * from provider matches only: an administrative slot's metrics read as unobserved, so they are
 * flagged partial and never counted as zero.
 */
export function aggregateTeamContributions(
  contributions: readonly TeamMatchContribution[],
): TeamAggregateStats {
  return aggregateStatContributions(
    contributions.map((contribution) =>
      isProviderContribution(contribution) ? contribution : withoutMetrics(contribution),
    ),
  );
}

function withoutMetrics(contribution: TeamMatchContribution): TeamMatchContribution {
  return {
    ...contribution,
    minutesPlayed: null,
    goals: null,
    assists: null,
    shots: null,
    passAttempts: null,
    passesMade: null,
    tackleAttempts: null,
    tacklesMade: null,
    saves: null,
    yellowCards: null,
    redCards: null,
    isMvp: null,
    rating: null,
  };
}
