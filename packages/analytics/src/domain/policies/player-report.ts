import type { PlayedMatch } from "../entities/player-match.ts";
import type { PlayerFindings, PlayerRecommendation } from "./player-findings.ts";
import {
  compareHighest,
  countMvps,
  countStat,
  matchRecord,
  meanRating,
  type CountMetric,
  type MatchRecord,
  type MeanMetric,
} from "./player-metrics.ts";

export interface BestMatch {
  readonly providerKey: string;
  readonly externalMatchId: string;
  readonly occurredAt: Date;
  readonly outcome: PlayedMatch["outcome"];
  readonly opponentName: string;
  readonly goalsFor: number | null;
  readonly goalsAgainst: number | null;
  readonly rating: number;
  readonly goals: number | null;
  readonly assists: number | null;
  readonly isMvp: boolean | null;
}

export interface PerformanceReport {
  readonly matches: number;
  readonly record: MatchRecord;
  readonly rating: MeanMetric;
  readonly goals: CountMetric;
  readonly assists: CountMetric;
  readonly mvps: CountMetric;
  /** `null` when no appearance has a rating. */
  readonly bestMatch: BestMatch | null;
  /** The most pressing opportunity, else the clearest strength, else nothing to recommend. */
  readonly recommendation: PlayerRecommendation | null;
}

export function buildPerformanceReport(
  newestPlayed: readonly PlayedMatch[],
  findings: PlayerFindings,
): PerformanceReport {
  const lines = newestPlayed.map((match) => match.own);
  const top = findings.opportunities[0] ?? findings.strengths[0];
  return {
    matches: newestPlayed.length,
    record: matchRecord(newestPlayed),
    rating: meanRating(lines),
    goals: countStat(lines, "goals"),
    assists: countStat(lines, "assists"),
    mvps: countMvps(lines),
    bestMatch: bestMatchOf(newestPlayed),
    recommendation: top?.recommendation ?? null,
  };
}

/** Rating, then goals plus assists, then MVP; the stable sort leaves the newest match first. */
function bestMatchOf(newestPlayed: readonly PlayedMatch[]): BestMatch | null {
  const contributions = ({ own }: PlayedMatch) => (own.goals ?? 0) + (own.assists ?? 0);
  const best = newestPlayed
    .filter((match) => match.own.rating !== null)
    .sort(
      (left, right) =>
        compareHighest(left.own.rating, right.own.rating) ||
        contributions(right) - contributions(left) ||
        Number(right.own.isMvp === true) - Number(left.own.isMvp === true),
    )[0];
  if (!best || best.own.rating === null) return null;
  const { own } = best;
  return {
    providerKey: best.providerKey,
    externalMatchId: best.externalMatchId,
    occurredAt: best.occurredAt,
    outcome: best.outcome,
    opponentName: best.opponentName,
    goalsFor: best.goalsFor,
    goalsAgainst: best.goalsAgainst,
    rating: best.own.rating,
    goals: own.goals,
    assists: own.assists,
    isMvp: own.isMvp,
  };
}
