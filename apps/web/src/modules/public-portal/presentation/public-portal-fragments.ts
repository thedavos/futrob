import type {
  CompetitionFormatDto,
  PublicCalendarEntryDto,
  PublicStandingTableDto,
} from "@futrob/api-contracts";

// A literal colon is escaped by encodeURIComponent, so it can stand in for
// percent signs without collisions or a second decoding during hash navigation.
function fragmentPart(value: string) {
  return encodeURIComponent(value).replaceAll("%", ":");
}

// A table may move when another group or stage is published. Only fall back to
// its position if two tables have the same public label.
export function standingsGroupIds(tables: readonly PublicStandingTableDto[]) {
  const counts = new Map<string, number>();
  for (const { groupLabel } of tables) {
    if (groupLabel) counts.set(groupLabel, (counts.get(groupLabel) ?? 0) + 1);
  }
  return tables.map(({ groupLabel }, index) =>
    groupLabel && counts.get(groupLabel) === 1
      ? `standings-group-${fragmentPart(groupLabel)}`
      : `standings-table-${index + 1}`,
  );
}

export function repeatedCoverRounds(
  entries: readonly PublicCalendarEntryDto[],
  format: CompetitionFormatDto,
) {
  // League and group rounds can restart at one in the knockout stage.
  const repeatedRounds = new Set<number>();
  if (format === "league-playoffs" || format === "groups-knockout") {
    const seen = new Set<number>();
    for (const { roundNumber } of entries) {
      if (seen.has(roundNumber)) repeatedRounds.add(roundNumber);
      seen.add(roundNumber);
    }
  }
  return repeatedRounds;
}

// Pairing and kick-off stay stable across list order, score and status changes.
export function calendarMatchId(entry: PublicCalendarEntryDto) {
  const pair = fragmentPart(JSON.stringify([entry.homeTeamName, entry.awayTeamName]));
  return `calendar-match-${entry.roundNumber}-${Date.parse(entry.scheduledStartAt)}-${pair}`;
}

export function calendarRoundAnchor(round: number) {
  return `calendar-round-${round}`;
}

export function coverRoundTargets(
  entries: readonly PublicCalendarEntryDto[],
  repeatedRounds: ReadonlySet<number>,
) {
  const targets = new Map<string, PublicCalendarEntryDto>();
  for (const entry of entries) {
    const round = entry.roundNumber;
    targets.set(
      repeatedRounds.has(round) ? calendarMatchId(entry) : calendarRoundAnchor(round),
      entry,
    );
  }
  return targets;
}
