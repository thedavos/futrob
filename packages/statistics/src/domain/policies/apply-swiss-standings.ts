import type { TeamId } from "@futrob/shared-kernel";
import type { CompetitionStandingRow } from "../entities/competition-standing-snapshot.ts";
import type { CompetitionSwissStandingContext } from "../ports/competition-standing-context-reader.port.ts";

/**
 * The Swiss table over the official rows, computed on each read (ADR-0027, section 4): byes
 * and withdrawals never rebuild the snapshot, which keeps holding approved results only. Order:
 * points, Buchholz, goal difference, goals for, seed. Played and W/D/L stay official, so a bye
 * adds points but no match. There is no table before the first official result or credited bye;
 * a round settled only by a bye already lists the rested Team (#359).
 */
export function applySwissStandings(
  officialRows: readonly CompetitionStandingRow[],
  context: CompetitionSwissStandingContext,
): CompetitionStandingRow[] {
  if (
    officialRows.length === 0 &&
    context.opponentsByTeam.size === 0 &&
    context.byesByTeam.size === 0
  ) {
    return [];
  }

  const official = new Map(officialRows.map((row) => [row.teamId, row]));
  const seedOrder = new Map(context.seed.map((teamId, index) => [teamId, index]));
  const teamIds = [...new Set([...context.seed, ...official.keys()])];
  const byesOf = (teamId: TeamId) => context.byesByTeam.get(teamId) ?? 0;
  const points = new Map(
    teamIds.map((teamId) => [
      teamId,
      (official.get(teamId)?.points ?? 0) + byesOf(teamId) * context.pointsPerBye,
    ]),
  );
  const pointsOf = (teamId: TeamId) => points.get(teamId) ?? 0;
  const withdrawn = new Set(context.withdrawnTeamIds);

  return teamIds
    .map((teamId): CompetitionStandingRow => {
      const row = official.get(teamId) ?? emptyRow(teamId);
      const rivals = context.opponentsByTeam.get(teamId) ?? [];
      return {
        ...row,
        points: pointsOf(teamId),
        swiss: {
          // A bye counts the Team itself as a virtual rival, so resting costs no Buchholz.
          buchholz:
            rivals.reduce((total, rival) => total + pointsOf(rival), 0) +
            byesOf(teamId) * pointsOf(teamId),
          byes: byesOf(teamId),
          withdrawn: withdrawn.has(teamId),
        },
      };
    })
    .sort(
      (left, right) =>
        right.points - left.points ||
        (right.swiss?.buchholz ?? 0) - (left.swiss?.buchholz ?? 0) ||
        right.goalDifference - left.goalDifference ||
        right.goalsFor - left.goalsFor ||
        (seedOrder.get(left.teamId) ?? seedOrder.size) -
          (seedOrder.get(right.teamId) ?? seedOrder.size),
    )
    .map((row, index) => ({ ...row, position: index + 1 }));
}

function emptyRow(teamId: TeamId): CompetitionStandingRow {
  return {
    position: 1,
    teamId,
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    goalDifference: 0,
    points: 0,
    form: [],
  };
}
