import type { TeamAggregateStats } from "../entities/team-aggregate-stats.ts";
import {
  isProviderContribution,
  type TeamMatchContribution,
} from "../entities/team-match-contribution.ts";
import { aggregateStatContributions } from "./aggregate-contribution-stats.ts";

/** Team metrics come from provider matches only; an administrative slot has none (#356). */
export function aggregateTeamContributions(
  contributions: readonly TeamMatchContribution[],
): TeamAggregateStats {
  return aggregateStatContributions(contributions.filter(isProviderContribution));
}
