import type { PlayerMatchLine, PlayerWindowMatch, RadarScorer } from "@futrob/analytics";
import {
  computePlayerAttributeOverview,
  playerPitchRole,
  type PlayerProfileMatch,
  type ProviderPlayerMatchStats,
} from "@futrob/game-data";

/** Translates a provider match into the neutral vocabulary of `analytics`. */
export function toPlayerWindowMatch(
  { match, sample, lineupMissing, teammates }: PlayerProfileMatch,
  externalClubId: string,
): PlayerWindowMatch {
  const isHome = match.home.externalClubId === externalClubId;
  const own = isHome ? match.home : match.away;
  const opponent = isHome ? match.away : match.home;
  return {
    providerKey: match.provider.key,
    externalMatchId: match.provider.externalMatchId,
    occurredAt: match.occurredAt,
    outcome: sample?.outcome ?? "unknown",
    opponentName: opponent.name,
    goalsFor: own.goalsMissing ? null : own.goals,
    goalsAgainst: opponent.goalsMissing ? null : opponent.goals,
    own: sample ? toLine(sample.appearance) : null,
    lineupMissing,
    teammates: teammates.map(toLine),
  };
}

function toLine(stats: ProviderPlayerMatchStats): PlayerMatchLine {
  return {
    playerId: stats.externalPlayerId,
    displayName: stats.displayName,
    position: stats.position,
    role: playerPitchRole(stats.position),
    goals: stats.goals,
    assists: stats.assists,
    shots: stats.shots,
    passAttempts: stats.passAttempts,
    passesMade: stats.passesMade,
    tackleAttempts: stats.tackleAttempts,
    tacklesMade: stats.tacklesMade,
    saves: stats.saves,
    yellowCards: stats.yellowCards,
    redCards: stats.redCards,
    isMvp: stats.isMvp,
    rating: stats.rating,
  };
}

/** The free profile's radar formula, applied to any player's appearances. */
export const futrobRadarScorer: RadarScorer = (appearances) =>
  computePlayerAttributeOverview(
    appearances.map(({ line, outcome }) => ({ role: line.role, outcome, appearance: line })),
  ).map(({ category, score, components }) => ({
    attribute: category,
    // The formula scores an attribute 0 when nothing behind it was reported.
    score: components.some((component) => component.score !== null) ? score : null,
  }));
