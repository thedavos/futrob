import { addDays } from "@futrob/shared-kernel";
import type {
  PlayerMatchLine,
  PlayerWindowMatch,
  RadarAttribute,
  RadarScorer,
} from "../entities/player-match.ts";

const FIRST_MATCH = new Date("2026-08-01T20:00:00.000Z");

/** Match day `n`, one match per day, in chronological order. */
export function day(n: number): Date {
  return addDays(FIRST_MATCH, n);
}

export function line(overrides: Partial<PlayerMatchLine> = {}): PlayerMatchLine {
  return {
    playerId: "me",
    displayName: "Davos",
    position: "forward",
    role: "attack",
    goals: 0,
    assists: 0,
    shots: 0,
    passAttempts: 0,
    passesMade: 0,
    tackleAttempts: 0,
    tacklesMade: 0,
    saves: 0,
    yellowCards: 0,
    redCards: 0,
    isMvp: false,
    rating: 7,
    ...overrides,
  };
}

export function mate(playerId: string, overrides: Partial<PlayerMatchLine> = {}) {
  return line({ playerId, displayName: `Mate ${playerId}`, ...overrides });
}

/** A line whose every statistic is missing from the provider payload. */
export const UNREPORTED = {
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
} satisfies Partial<PlayerMatchLine>;

export function match(n: number, overrides: Partial<PlayerWindowMatch> = {}): PlayerWindowMatch {
  return {
    providerKey: "ea-clubs",
    externalMatchId: `match-${String(n).padStart(3, "0")}`,
    occurredAt: day(n),
    outcome: "win",
    opponentName: "Rival",
    goalsFor: 2,
    goalsAgainst: 1,
    own: line(),
    lineupMissing: false,
    teammates: [],
    ...overrides,
  };
}

/** `count` consecutive appearances. */
export function season(
  count: number,
  build: (n: number) => Partial<PlayerWindowMatch> = () => ({}),
): PlayerWindowMatch[] {
  return Array.from({ length: count }, (_, n) => match(n, build(n)));
}

export function absence(n: number): PlayerWindowMatch {
  return match(n, { own: null });
}

export function gap(n: number): PlayerWindowMatch {
  return match(n, { own: null, lineupMissing: true });
}

export function radarOf(score: number | null): RadarAttribute[] {
  return (["attack", "pass", "defense", "impact", "discipline"] as const).map((attribute) => ({
    attribute,
    score,
  }));
}

/** Scores every attribute with the number of appearances it received. */
export const countingRadar: RadarScorer = (appearances) =>
  radarOf(appearances.length === 0 ? null : appearances.length);
