import type {
  AppearanceLine,
  PlayedMatch,
  PlayerMatchLine,
  PlayerRole,
  PlayerWindowMatch,
  RadarAttribute,
  RadarScorer,
} from "../entities/player-match.ts";
import {
  countMvps,
  countStat,
  isPlayed,
  matchRecord,
  meanRating,
  newestFirst,
  observedPeriod,
  primaryPosition,
  ratioOf,
  type CountMetric,
  type MatchRecord,
  type MeanMetric,
  type ObservedPeriod,
  type RatioMetric,
} from "./player-metrics.ts";

export interface ComparedPlayerStats {
  readonly rating: MeanMetric;
  readonly goals: CountMetric;
  readonly assists: CountMetric;
  readonly mvps: CountMetric;
  readonly shots: CountMetric;
  readonly passesMade: CountMetric;
  readonly tacklesMade: CountMetric;
  readonly saves: CountMetric;
  readonly passAccuracy: RatioMetric;
  readonly shotConversion: RatioMetric;
  readonly tackleSuccess: RatioMetric;
}

export type RoleMetricKey = Exclude<
  keyof ComparedPlayerStats,
  "rating" | "goals" | "assists" | "mvps" | "passAccuracy" | "shotConversion"
>;

/** What each role adds to the metrics every comparison shows. */
const ROLE_METRICS = {
  attack: ["shots"],
  midfield: ["passesMade", "tacklesMade"],
  defense: ["tacklesMade", "tackleSuccess"],
  goalkeeper: ["saves"],
  unknown: [],
} as const satisfies Record<PlayerRole, readonly RoleMetricKey[]>;

export interface ComparedPlayer {
  readonly displayName: string;
  readonly position: string | null;
  readonly role: PlayerRole;
  readonly stats: ComparedPlayerStats;
  readonly radar: readonly RadarAttribute[];
}

export type TeammateComparison =
  | { readonly status: "teammate_not_found" }
  | {
      readonly status: "ready";
      readonly teammateId: string;
      readonly sharedMatches: number;
      readonly sharedPeriod: ObservedPeriod;
      readonly record: MatchRecord;
      /** Metrics relevant to either player's role, in display order. */
      readonly roleMetrics: readonly RoleMetricKey[];
      readonly player: ComparedPlayer;
      readonly teammate: ComparedPlayer;
    };

export interface SharedMatch {
  readonly match: PlayedMatch;
  readonly teammate: PlayerMatchLine;
}

/** Both players appeared for the same club in every returned match, newest first. */
export function sharedMatchesWith(
  matches: readonly PlayerWindowMatch[],
  teammateId: string,
): SharedMatch[] {
  return newestFirst(matches.filter(isPlayed)).flatMap((match) => {
    const teammate = match.teammates.find((line) => line.playerId === teammateId);
    return teammate && teammate.playerId !== match.own.playerId ? [{ match, teammate }] : [];
  });
}

const COMPARED_STATS = [
  "goals",
  "assists",
  "shots",
  "passAttempts",
  "passesMade",
  "tackleAttempts",
  "tacklesMade",
  "saves",
  "yellowCards",
  "redCards",
  "isMvp",
  "rating",
] as const satisfies readonly (keyof PlayerMatchLine)[];

/**
 * Drops from both lines each statistic that either player lacks in the match, so every metric
 * and radar attribute rests on the same matches for both.
 */
function comparableMatch({ match, teammate }: SharedMatch): SharedMatch {
  const hidden = Object.fromEntries(
    COMPARED_STATS.filter((stat) => match.own[stat] === null || teammate[stat] === null).map(
      (stat) => [stat, null],
    ),
  );
  return {
    match: { ...match, own: { ...match.own, ...hidden } },
    teammate: { ...teammate, ...hidden },
  };
}

/**
 * Compares two players over the matches they shared, and only those. A metric's `sampleCount`
 * is the number of shared matches where both players reported it.
 */
export function compareWithTeammate(
  matches: readonly PlayerWindowMatch[],
  teammateId: string,
  scoreRadar: RadarScorer,
): TeammateComparison {
  const shared = sharedMatchesWith(matches, teammateId).map(comparableMatch);
  const sharedPeriod = observedPeriod(shared.map(({ match }) => match));
  if (!sharedPeriod) return { status: "teammate_not_found" };

  const player = comparedPlayer(
    shared.map(({ match }) => toAppearance(match, match.own)),
    scoreRadar,
  );
  const teammate = comparedPlayer(
    shared.map((item) => toAppearance(item.match, item.teammate)),
    scoreRadar,
  );
  return {
    status: "ready",
    teammateId,
    sharedMatches: shared.length,
    sharedPeriod,
    record: matchRecord(shared.map(({ match }) => match)),
    roleMetrics: [...new Set([...ROLE_METRICS[player.role], ...ROLE_METRICS[teammate.role]])],
    player,
    teammate,
  };
}

function toAppearance(match: PlayedMatch, line: PlayerMatchLine): AppearanceLine {
  return { occurredAt: match.occurredAt, outcome: match.outcome, line };
}

function comparedPlayer(
  appearances: readonly AppearanceLine[],
  scoreRadar: RadarScorer,
): ComparedPlayer {
  const lines = appearances.map(({ line }) => line);
  return {
    displayName: lines[0]?.displayName ?? "",
    ...primaryPosition(lines),
    stats: {
      rating: meanRating(lines),
      goals: countStat(lines, "goals"),
      assists: countStat(lines, "assists"),
      mvps: countMvps(lines),
      shots: countStat(lines, "shots"),
      passesMade: countStat(lines, "passesMade"),
      tacklesMade: countStat(lines, "tacklesMade"),
      saves: countStat(lines, "saves"),
      passAccuracy: ratioOf(lines, "passesMade", "passAttempts"),
      shotConversion: ratioOf(lines, "goals", "shots"),
      tackleSuccess: ratioOf(lines, "tacklesMade", "tackleAttempts"),
    },
    radar: scoreRadar(appearances),
  };
}
