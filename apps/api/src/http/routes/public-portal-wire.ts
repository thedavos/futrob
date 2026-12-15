import type { PublicBracket, PublicCalendarEntry, PublicStandingRow } from "@futrob/public-portal";

/**
 * Opt-in row fields are left undefined when not asked for, which drops them from the JSON:
 * older clients validate rows strictly and keep the shape they know.
 */
export function standingRowToWire(row: PublicStandingRow, includes: ReadonlySet<string>) {
  const { teamRef, pointsDeducted, ...shared } = row;
  return {
    ...shared,
    pointsDeducted: includes.has("deductions") ? pointsDeducted : undefined,
    teamRef: includes.has("team_refs") ? teamRef : undefined,
  };
}

export function calendarEntryToWire(
  entry: PublicCalendarEntry,
  withOrigin: boolean,
  withRound = false,
) {
  return {
    roundRef: withRound ? entry.roundRef : undefined,
    stageKind: withRound ? entry.stageKind : undefined,
    roundNumber: entry.roundNumber,
    resultRef: entry.resultRef,
    fixtureRef: entry.fixtureRef,
    scheduledStartAt: entry.scheduledStartAt.toISOString(),
    homeTeamName: entry.homeTeamName,
    awayTeamName: entry.awayTeamName,
    status: entry.status,
    score: entry.score,
    // Undefined is dropped from the JSON: clients that did not ask keep the old shape.
    resultOrigin: withOrigin ? entry.resultOrigin : undefined,
  };
}

export function bracketToWire(bracket: PublicBracket | null) {
  if (!bracket) return null;
  return {
    timeZone: bracket.timeZone,
    stages: bracket.stages.map((stage) => ({
      kind: stage.kind,
      rounds: stage.rounds.map((round) => ({
        number: round.number,
        scheduledStartAt: round.scheduledStartAt.toISOString(),
        encounters: round.encounters.map((encounter) => ({
          ...encounter,
          scheduledStartAt: encounter.scheduledStartAt.toISOString(),
        })),
      })),
    })),
  };
}
