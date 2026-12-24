import { compareByTime, TIME_SORT_DIRECTION } from "@futrob/shared-kernel";
import type {
  AppearanceLine,
  MatchOutcome,
  PlayedMatch,
  PlayerMatchLine,
  PlayerRole,
  PlayerWindowMatch,
} from "../entities/player-match.ts";

export interface MeanMetric {
  /** `null` when no appearance reported the metric. */
  readonly value: number | null;
  readonly sampleCount: number;
}

export interface CountMetric {
  readonly total: number | null;
  readonly perMatch: number | null;
  /** Appearances that reported the metric, which may be fewer than those played. */
  readonly sampleCount: number;
}

/** `zero_denominator` is a reported 0/0: it is neither 0 % nor missing data. */
export type RatioMetric =
  | {
      readonly state: "available";
      readonly value: number;
      readonly made: number;
      readonly attempts: number;
      readonly sampleCount: number;
    }
  | {
      readonly state: "zero_denominator";
      readonly value: null;
      readonly made: number;
      readonly attempts: 0;
      readonly sampleCount: number;
    }
  | {
      readonly state: "missing";
      readonly value: null;
      readonly made: null;
      readonly attempts: null;
      readonly sampleCount: 0;
    };

export interface MatchRecord {
  readonly wins: number;
  readonly draws: number;
  readonly losses: number;
  readonly unknown: number;
  /** Wins over matches with a known outcome (0–1); draws count as matches without a win. */
  readonly winRate: number | null;
}

export interface ObservedPeriod {
  readonly from: Date;
  readonly to: Date;
}

type NumericStat = {
  [K in keyof PlayerMatchLine]: PlayerMatchLine[K] extends number | null ? K : never;
}[keyof PlayerMatchLine];

function reported(values: readonly (number | null)[]): number[] {
  return values.filter((value) => value !== null);
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function meanRating(lines: readonly PlayerMatchLine[]): MeanMetric {
  const ratings = reported(lines.map((line) => line.rating));
  return {
    value: ratings.length === 0 ? null : sum(ratings) / ratings.length,
    sampleCount: ratings.length,
  };
}

function count(values: readonly (number | null)[]): CountMetric {
  const known = reported(values);
  if (known.length === 0) return { total: null, perMatch: null, sampleCount: 0 };
  const total = sum(known);
  return { total, perMatch: total / known.length, sampleCount: known.length };
}

export function countStat(lines: readonly PlayerMatchLine[], stat: NumericStat): CountMetric {
  return count(lines.map((line) => line[stat]));
}

export function countMvps(lines: readonly PlayerMatchLine[]): CountMetric {
  return count(lines.map((line) => (line.isMvp === null ? null : line.isMvp ? 1 : 0)));
}

/** Goals plus assists, only where the provider reported both. */
export function countGoalInvolvements(lines: readonly PlayerMatchLine[]): CountMetric {
  return count(
    lines.map((line) =>
      line.goals === null || line.assists === null ? null : line.goals + line.assists,
    ),
  );
}

/** Weighted by attempts, using only appearances that reported both sides of the ratio. */
export function ratioOf(
  lines: readonly PlayerMatchLine[],
  made: NumericStat,
  attempts: NumericStat,
): RatioMetric {
  let madeTotal = 0;
  let attemptTotal = 0;
  let sampleCount = 0;
  for (const line of lines) {
    const lineMade = line[made];
    const lineAttempts = line[attempts];
    if (lineMade === null || lineAttempts === null) continue;
    madeTotal += lineMade;
    attemptTotal += lineAttempts;
    sampleCount += 1;
  }
  if (sampleCount === 0) {
    return { state: "missing", value: null, made: null, attempts: null, sampleCount: 0 };
  }
  if (attemptTotal === 0) {
    return { state: "zero_denominator", value: null, made: madeTotal, attempts: 0, sampleCount };
  }
  return {
    state: "available",
    value: madeTotal / attemptTotal,
    made: madeTotal,
    attempts: attemptTotal,
    sampleCount,
  };
}

export function matchRecord(matches: readonly { readonly outcome: MatchOutcome }[]): MatchRecord {
  const total = (outcome: MatchOutcome) =>
    matches.filter((match) => match.outcome === outcome).length;
  const wins = total("win");
  const draws = total("draw");
  const losses = total("loss");
  const decided = wins + draws + losses;
  return {
    wins,
    draws,
    losses,
    unknown: total("unknown"),
    winRate: decided === 0 ? null : wins / decided,
  };
}

export function isPlayed(match: PlayerWindowMatch): match is PlayedMatch {
  return match.own !== null;
}

/** Newest first; the match id settles equal timestamps so every result is deterministic. */
export function newestFirst<T extends PlayerWindowMatch>(matches: readonly T[]): T[] {
  const byTime = compareByTime<T>((match) => match.occurredAt, TIME_SORT_DIRECTION.desc);
  return [...matches].sort(
    (left, right) =>
      byTime(left, right) || compareText(left.externalMatchId, right.externalMatchId),
  );
}

/** Code-unit order, independent of the server locale. */
export function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Highest first, with missing values last. */
export function compareHighest(left: number | null, right: number | null): number {
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return right - left;
}

export function observedPeriod(
  matches: readonly { readonly occurredAt: Date }[],
): ObservedPeriod | null {
  if (matches.length === 0) return null;
  const times = matches.map((match) => match.occurredAt.getTime());
  return { from: new Date(Math.min(...times)), to: new Date(Math.max(...times)) };
}

export function ownAppearances(matches: readonly PlayedMatch[]): AppearanceLine[] {
  return matches.map(({ occurredAt, outcome, own }) => ({ occurredAt, outcome, line: own }));
}

export interface PrimaryPosition {
  readonly position: string | null;
  readonly role: PlayerRole;
}

/**
 * The position played most often; a tie goes to the most recent one. Appearances without a
 * position form their own group, so a mostly unknown sample stays unknown.
 */
export function primaryPosition(newestLines: readonly PlayerMatchLine[]): PrimaryPosition {
  const groups = new Map<string | null, { role: PlayerRole; count: number }>();
  for (const line of newestLines) {
    const position = line.position?.trim() || null;
    const group = groups.get(position);
    if (group) group.count += 1;
    else groups.set(position, { role: line.role, count: 1 });
  }
  let primary: { position: string | null; role: PlayerRole; count: number } | null = null;
  for (const [position, group] of groups) {
    if (!primary || group.count > primary.count) primary = { position, ...group };
  }
  return { position: primary?.position ?? null, role: primary?.role ?? "unknown" };
}
