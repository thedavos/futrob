import type { PlayerWindowMatch } from "../entities/player-match.ts";
import {
  compareHighest,
  compareText,
  isPlayed,
  matchRecord,
  meanRating,
  newestFirst,
  type MatchRecord,
  type MeanMetric,
} from "./player-metrics.ts";
import { sharedMatchesWith } from "./teammate-comparison.ts";

/** Shared matches a pair needs before it can be highlighted (issue #473). */
export const MIN_CHEMISTRY_SHARED_MATCHES = 5;

export interface TeammateChemistry {
  readonly teammateId: string;
  readonly displayName: string;
  readonly sharedMatches: number;
  readonly lastSharedAt: Date;
  readonly record: MatchRecord;
  /** The player's own rating in the shared matches, not the teammate's. */
  readonly ownRating: MeanMetric;
}

export interface PlayerChemistry {
  /** Every appearance in the period, so the shared matches are part of the reference. */
  readonly baseline: {
    readonly includesSharedMatches: true;
    readonly matches: number;
    readonly record: MatchRecord;
    readonly ownRating: MeanMetric;
  };
  readonly teammates: readonly TeammateChemistry[];
  readonly bestPair:
    | { readonly status: "ready"; readonly teammateId: string; readonly sharedMatches: number }
    | {
        readonly status: "insufficient_sample";
        readonly requiredSharedMatches: number;
        readonly mostSharedMatches: number;
      };
}

/**
 * Describes results alongside each teammate. It is an association in the observed sample: it
 * does not say that the pair causes the result, and it knows nothing about passes between them.
 */
export function describeChemistry(matches: readonly PlayerWindowMatch[]): PlayerChemistry {
  const played = newestFirst(matches.filter(isPlayed));
  const teammateIds = new Set(
    played.flatMap((match) => match.teammates.map((line) => line.playerId)),
  );
  const teammates = [...teammateIds].flatMap((teammateId): TeammateChemistry[] => {
    const shared = sharedMatchesWith(played, teammateId);
    const latest = shared[0];
    if (!latest) return [];
    return [
      {
        teammateId,
        displayName: latest.teammate.displayName,
        sharedMatches: shared.length,
        lastSharedAt: latest.match.occurredAt,
        record: matchRecord(shared.map(({ match }) => match)),
        ownRating: meanRating(shared.map(({ match }) => match.own)),
      },
    ];
  });
  teammates.sort(
    (left, right) =>
      right.sharedMatches - left.sharedMatches || compareText(left.teammateId, right.teammateId),
  );
  const best = teammates
    .filter((pair) => pair.sharedMatches >= MIN_CHEMISTRY_SHARED_MATCHES)
    .sort(compareChemistry)[0];

  return {
    baseline: {
      includesSharedMatches: true,
      matches: played.length,
      record: matchRecord(played),
      ownRating: meanRating(played.map((match) => match.own)),
    },
    teammates,
    bestPair: best
      ? { status: "ready", teammateId: best.teammateId, sharedMatches: best.sharedMatches }
      : {
          status: "insufficient_sample",
          requiredSharedMatches: MIN_CHEMISTRY_SHARED_MATCHES,
          mostSharedMatches: teammates[0]?.sharedMatches ?? 0,
        },
  };
}

/** Win rate, then own rating, then shared matches (all highest first), then provider player ID. */
function compareChemistry(left: TeammateChemistry, right: TeammateChemistry): number {
  return (
    compareHighest(left.record.winRate, right.record.winRate) ||
    compareHighest(left.ownRating.value, right.ownRating.value) ||
    right.sharedMatches - left.sharedMatches ||
    compareText(left.teammateId, right.teammateId)
  );
}
