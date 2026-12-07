import type { PublicStandingRow } from "../domain/entities/public-competition.ts";
import type { PublicStandingsSourceRow } from "../domain/ports/public-standings-reader.port.ts";
import type { PublicTeamIdentity } from "../domain/ports/public-team-directory.port.ts";

/** Field-by-field copy of an official row under the team's public identity. */
export function toPublicStandingRow(
  row: PublicStandingsSourceRow,
  team: PublicTeamIdentity,
): PublicStandingRow {
  const publicRow: PublicStandingRow = {
    position: row.position,
    teamName: team.name,
    teamRef: team.ref,
    played: row.played,
    wins: row.wins,
    draws: row.draws,
    losses: row.losses,
    goalsFor: row.goalsFor,
    goalsAgainst: row.goalsAgainst,
    goalDifference: row.goalDifference,
    points: row.points,
    pointsDeducted: row.pointsDeducted,
    form: row.form,
  };
  return row.swiss
    ? {
        ...publicRow,
        buchholz: row.swiss.buchholz,
        byes: row.swiss.byes,
        withdrawn: row.swiss.withdrawn,
      }
    : publicRow;
}
