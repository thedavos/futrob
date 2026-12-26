import { compareByTime } from "@futrob/shared-kernel";
import type { PlayedMatch, PlayerMatchLine, PlayerWindowMatch } from "../entities/player-match.ts";
import { MIN_CONSISTENCY_RATINGS } from "./player-findings.ts";
import { isPlayed, meanRating } from "./player-metrics.ts";

export interface ObservedStreak {
  readonly length: number;
  /** First and last match of the streak; `null` when its length is 0. */
  readonly from: Date | null;
  readonly to: Date | null;
  /** The streak touches the start of the sample or a data gap, so it may have been longer. */
  readonly atLeast: boolean;
}

export interface StreakSummary {
  /** `null` when a gap or a missing value hides how the sample ends. */
  readonly current: ObservedStreak | null;
  /** Longest observed; the most recent one wins a tie. `null` without a single known value. */
  readonly longest: ObservedStreak | null;
  /** Appearances whose value was reported. */
  readonly sampleCount: number;
}

export type PlayerStreaks =
  | {
      readonly status: "unavailable";
      /** `incomplete_window`: a match type failed to load, so gaps could be anywhere. */
      readonly reason: "no_appearances" | "incomplete_window";
    }
  | {
      readonly status: "ready";
      /** Records of the recent window only, never of the player's career. */
      readonly scope: "recent_window";
      readonly appearances: number;
      readonly wins: StreakSummary;
      readonly scoring: StreakSummary;
      readonly assisting: StreakSummary;
    };

/**
 * Streaks count consecutive appearances. A confirmed absence does not end one; a missing
 * lineup or value does, because the player's match there is unknown.
 */
export function summarizeStreaks(
  matches: readonly PlayerWindowMatch[],
  windowIncomplete: boolean,
): PlayerStreaks {
  if (windowIncomplete) return { status: "unavailable", reason: "incomplete_window" };
  const appearances = matches
    .filter(isPlayed)
    .sort(compareByTime((match: PlayedMatch) => match.occurredAt));
  if (appearances.length === 0) return { status: "unavailable", reason: "no_appearances" };
  const gaps = matches
    .filter((match) => !isPlayed(match) && match.lineupMissing)
    .map((match) => match.occurredAt.getTime());
  const summarize = (test: (match: PlayedMatch) => boolean | null) =>
    summarizeStreak(appearances, gaps, test);

  return {
    status: "ready",
    scope: "recent_window",
    appearances: appearances.length,
    wins: summarize(({ outcome }) => (outcome === "unknown" ? null : outcome === "win")),
    scoring: summarize(({ own }) => (own.goals === null ? null : own.goals > 0)),
    assisting: summarize(({ own }) => (own.assists === null ? null : own.assists > 0)),
  };
}

function summarizeStreak(
  chronological: readonly PlayedMatch[],
  gaps: readonly number[],
  test: (match: PlayedMatch) => boolean | null,
): StreakSummary {
  const none: ObservedStreak = { length: 0, from: null, to: null, atLeast: false };
  let longest = none;
  let run: ObservedStreak | null = null;
  // Nothing is known before the first appearance, so the sample starts after a gap.
  let afterGap = true;
  let sampleCount = 0;
  let previousTime: number | null = null;

  const close = (interrupted: boolean) => {
    if (run) {
      const closed = interrupted ? { ...run, atLeast: true } : run;
      if (closed.length >= longest.length) longest = closed;
    }
    run = null;
  };

  for (const match of chronological) {
    const time = match.occurredAt.getTime();
    const since = previousTime;
    // Inclusive: the real order of a gap that ties with an appearance is unknown.
    if (since !== null && gaps.some((gap) => gap >= since && gap <= time)) {
      close(true);
      afterGap = true;
    }
    previousTime = time;

    const value = test(match);
    if (value === null) {
      close(true);
      afterGap = true;
      continue;
    }
    sampleCount += 1;
    if (value) {
      const current: ObservedStreak | null = run;
      run = extendStreak(current, match.occurredAt, afterGap);
    } else {
      close(false);
    }
    afterGap = false;
  }

  const last = previousTime;
  const endsInGap = afterGap || (last !== null && gaps.some((gap) => gap >= last));
  const current = run ?? none;
  close(endsInGap);
  return {
    current: endsInGap ? null : current,
    longest: sampleCount === 0 ? null : longest,
    sampleCount,
  };
}

function extendStreak(run: ObservedStreak | null, at: Date, afterGap: boolean): ObservedStreak {
  return run
    ? { ...run, length: run.length + 1, to: at }
    : { length: 1, from: at, to: at, atLeast: afterGap };
}

export type RatingConsistency =
  | {
      readonly status: "insufficient_sample" | "missing_data";
      readonly sampleCount: number;
      readonly required: number;
    }
  | {
      readonly status: "ready";
      readonly formula: "population_standard_deviation";
      /** Rating points; lower means steadier. */
      readonly deviation: number;
      readonly mean: number;
      readonly lowest: number;
      readonly highest: number;
      readonly sampleCount: number;
      readonly required: number;
    };

/**
 * Rating variation as the population standard deviation: `sqrt(Σ(rating − mean)² / n)` over the
 * appearances with a reported rating.
 */
export function measureRatingConsistency(lines: readonly PlayerMatchLine[]): RatingConsistency {
  const required = MIN_CONSISTENCY_RATINGS;
  const { value: mean, sampleCount } = meanRating(lines);
  if (mean === null) return { status: "missing_data", sampleCount, required };
  if (sampleCount < required) return { status: "insufficient_sample", sampleCount, required };
  const ratings = lines.flatMap(({ rating }) => (rating === null ? [] : [rating]));
  const variance = ratings.reduce((sum, rating) => sum + (rating - mean) ** 2, 0) / sampleCount;
  return {
    status: "ready",
    formula: "population_standard_deviation",
    deviation: Math.sqrt(variance),
    mean,
    lowest: Math.min(...ratings),
    highest: Math.max(...ratings),
    sampleCount,
    required,
  };
}
