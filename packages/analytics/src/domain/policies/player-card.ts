import type {
  PlayerRole,
  PlayerWindowMatch,
  RadarAttribute,
  RadarAttributeKey,
  RadarScorer,
} from "../entities/player-match.ts";
import {
  countStat,
  isPlayed,
  newestFirst,
  observedPeriod,
  ownAppearances,
  primaryPosition,
  type CountMetric,
  type ObservedPeriod,
} from "./player-metrics.ts";

export type FutrobRatingWeights = Readonly<Record<RadarAttributeKey, number>>;

/**
 * Role weights of «Valoración Futrob» v1. Each row adds up to 1.
 *
 * `rating = round(99 × Σ(weight × attribute score) ÷ 100)`, from 0 to 99.
 *
 * It is a Futrob rating, not an EA one, and it describes the shown sample only. A missing
 * attribute that carries weight leaves the rating unavailable instead of counting as 0.
 */
export const FUTROB_RATING_WEIGHTS = {
  attack: { attack: 0.4, pass: 0.15, defense: 0.05, impact: 0.3, discipline: 0.1 },
  midfield: { attack: 0.2, pass: 0.3, defense: 0.15, impact: 0.25, discipline: 0.1 },
  defense: { attack: 0.05, pass: 0.2, defense: 0.4, impact: 0.25, discipline: 0.1 },
  goalkeeper: { attack: 0, pass: 0.2, defense: 0.4, impact: 0.3, discipline: 0.1 },
  unknown: { attack: 0.2, pass: 0.2, defense: 0.2, impact: 0.2, discipline: 0.2 },
} satisfies Record<PlayerRole, FutrobRatingWeights>;

export const FUTROB_RATING_MAX = 99;

export interface FutrobRatingFormula {
  readonly id: "futrob-rating-v1";
  readonly source: "futrob";
  readonly min: 0;
  readonly max: typeof FUTROB_RATING_MAX;
  readonly role: PlayerRole;
  readonly weights: FutrobRatingWeights;
}

export type FutrobRating =
  | { readonly status: "ready"; readonly value: number; readonly formula: FutrobRatingFormula }
  | {
      readonly status: "unavailable";
      readonly missingAttributes: readonly RadarAttributeKey[];
      readonly formula: FutrobRatingFormula;
    };

const RADAR_ATTRIBUTES = [
  "attack",
  "pass",
  "defense",
  "impact",
  "discipline",
] as const satisfies readonly RadarAttributeKey[];

export function computeFutrobRating(
  radar: readonly RadarAttribute[],
  role: PlayerRole,
): FutrobRating {
  const weights = FUTROB_RATING_WEIGHTS[role];
  const formula: FutrobRatingFormula = {
    id: "futrob-rating-v1",
    source: "futrob",
    min: 0,
    max: FUTROB_RATING_MAX,
    role,
    weights,
  };
  const missingAttributes: RadarAttributeKey[] = [];
  let weighted = 0;
  for (const attribute of RADAR_ATTRIBUTES) {
    if (weights[attribute] === 0) continue;
    const score = radar.find((item) => item.attribute === attribute)?.score ?? null;
    if (score === null) missingAttributes.push(attribute);
    else weighted += weights[attribute] * score;
  }
  if (missingAttributes.length > 0) return { status: "unavailable", missingAttributes, formula };
  return {
    status: "ready",
    value: Math.min(
      FUTROB_RATING_MAX,
      Math.max(0, Math.round((weighted * FUTROB_RATING_MAX) / 100)),
    ),
    formula,
  };
}

/** Everything a shared image may show. It carries no ids, contact data or teammates. */
export interface PlayerCard {
  readonly gamertag: string;
  readonly club: {
    readonly name: string;
    readonly crestUrl: string | null;
    readonly initials: string;
  };
  readonly position: string | null;
  readonly role: PlayerRole;
  readonly attributes: readonly RadarAttribute[];
  readonly futrobRating: FutrobRating;
  readonly matches: number;
  readonly goals: CountMetric;
  readonly assists: CountMetric;
  /** First and last appearance behind the card; `null` without appearances. */
  readonly period: ObservedPeriod | null;
}

export function buildPlayerCard(input: {
  readonly gamertag: string;
  readonly club: { readonly name: string; readonly crestUrl: string | null };
  readonly matches: readonly PlayerWindowMatch[];
  readonly scoreRadar: RadarScorer;
}): PlayerCard {
  const played = newestFirst(input.matches.filter(isPlayed));
  const lines = played.map((match) => match.own);
  const attributes = input.scoreRadar(ownAppearances(played));
  const { position, role } = primaryPosition(lines);
  return {
    gamertag: input.gamertag,
    club: {
      name: input.club.name,
      crestUrl: input.club.crestUrl,
      initials: clubInitials(input.club.name),
    },
    position,
    role,
    attributes,
    futrobRating: computeFutrobRating(attributes, role),
    matches: played.length,
    goals: countStat(lines, "goals"),
    assists: countStat(lines, "assists"),
    period: observedPeriod(played),
  };
}

/** First letter of the first two words, or the first two letters of a single word. */
function clubInitials(name: string): string {
  const [first = "", second] = name.trim().split(/\s+/);
  const letters = second
    ? [...Array.from(first).slice(0, 1), ...Array.from(second).slice(0, 1)]
    : Array.from(first).slice(0, 2);
  return letters.join("").toLocaleUpperCase("en-US");
}
