import type { PublicCalendarEntryDto, PublicStandingTableDto } from "@futrob/api-contracts";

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

// The public calendar has no stage or encounter id. Use the public pairing and
// kick-off, independent of list order, score and status.
export function calendarMatchId(entry: PublicCalendarEntryDto) {
  const pair = fragmentPart(JSON.stringify([entry.homeTeamName, entry.awayTeamName]));
  return `calendar-match-${entry.roundNumber}-${Date.parse(entry.scheduledStartAt)}-${pair}`;
}
