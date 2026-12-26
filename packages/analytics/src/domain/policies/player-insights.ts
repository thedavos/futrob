import type { PlayerWindowMatch, RadarAttribute, RadarScorer } from "../entities/player-match.ts";
import {
  measureRatingConsistency,
  summarizeStreaks,
  type PlayerStreaks,
  type RatingConsistency,
} from "./player-consistency.ts";
import { findStrengthsAndOpportunities, type PlayerFindings } from "./player-findings.ts";
import {
  isPlayed,
  newestFirst,
  observedPeriod,
  ownAppearances,
  primaryPosition,
  type ObservedPeriod,
} from "./player-metrics.ts";
import { buildPerformanceReport, type PerformanceReport } from "./player-report.ts";
import { describeChemistry, type PlayerChemistry } from "./teammate-chemistry.ts";

export interface PlayerInsights {
  /** First and last appearance; `null` without appearances. */
  readonly observedPeriod: ObservedPeriod | null;
  readonly radar: readonly RadarAttribute[];
  readonly report: PerformanceReport;
  readonly findings: PlayerFindings;
  readonly chemistry: PlayerChemistry;
  readonly streaks: PlayerStreaks;
  readonly consistency: RatingConsistency;
}

/** Every section of the Player Plus analysis, from one window that is already loaded. */
export function buildPlayerInsights(input: {
  readonly matches: readonly PlayerWindowMatch[];
  readonly windowIncomplete: boolean;
  readonly scoreRadar: RadarScorer;
}): PlayerInsights {
  const played = newestFirst(input.matches.filter(isPlayed));
  const lines = played.map((match) => match.own);
  const radar = input.scoreRadar(ownAppearances(played));
  const period = observedPeriod(played);
  const findings = findStrengthsAndOpportunities({
    lines,
    role: primaryPosition(lines).role,
    radar,
    period,
  });
  return {
    observedPeriod: period,
    radar,
    report: buildPerformanceReport(played, findings),
    findings,
    chemistry: describeChemistry(input.matches),
    streaks: summarizeStreaks(input.matches, input.windowIncomplete),
    consistency: measureRatingConsistency(lines),
  };
}
