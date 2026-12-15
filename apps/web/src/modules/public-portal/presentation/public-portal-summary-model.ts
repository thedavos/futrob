import type {
  CompetitionFormatDto,
  PublicCalendarEntryDto,
  GetPublicRankingResponse,
  GetPublicStandingsResponse,
  PublicRankingKindDto,
  PublicStandingRowDto,
  PublicStandingTableDto,
} from "@futrob/api-contracts";
import { getDateTimeFormat, getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";

/**
 * The tables to show, in the server's order: one per league, group or Swiss stage (#359).
 * A response from a server that predates `tables` reads as one table from `rows`.
 */
export function publicStandingsTables(
  standings: GetPublicStandingsResponse["standings"],
): readonly PublicStandingTableDto[] {
  if (standings.tables.length > 0) return standings.tables;
  if (standings.rows.length === 0) return [];
  return [
    {
      stageKind: null,
      groupLabel: null,
      qualifyingSpots: standings.qualifyingSpots,
      rows: standings.rows,
    },
  ];
}

export interface FeaturedStandings {
  readonly table: PublicStandingTableDto;
  readonly home: PublicStandingRowDto;
  readonly away: PublicStandingRowDto;
}

/** The calendar has names only. A partial or ambiguous match cannot identify a pair of clubs. */
export function featuredStandings(
  entry: PublicCalendarEntryDto,
  format: CompetitionFormatDto,
  tables: readonly PublicStandingTableDto[],
): FeaturedStandings | null {
  if (
    entry.status !== "official" ||
    !entry.score?.length ||
    format === "knockout" ||
    entry.homeTeamName === entry.awayTeamName
  )
    return null;

  const matches = tables.flatMap((table) =>
    table.rows
      .filter((row) => row.teamName === entry.homeTeamName || row.teamName === entry.awayTeamName)
      .map((row) => ({ table, row })),
  );
  if (matches.length !== 2) return null;
  const home = matches.find(({ row }) => row.teamName === entry.homeTeamName);
  const away = matches.find(({ row }) => row.teamName === entry.awayTeamName);
  if (!home || !away || home.table !== away.table || home.row.withdrawn || away.row.withdrawn)
    return null;

  const { table } = home;
  if (
    !table.groupLabel &&
    (tables.length > 1 || table.stageKind === "groups" || format === "groups-knockout")
  )
    return null;
  return { table, home: home.row, away: away.row };
}

/**
 * Top rows highlighted as the qualifying zone. The places come from the fixture via the API
 * (FR-16); the table never guesses them. No cut is drawn when every row would qualify.
 */
export function publicStandingsCut(
  standings: Pick<PublicStandingTableDto, "qualifyingSpots" | "rows">,
): number | null {
  const spots = standings.qualifyingSpots;
  return spots !== null && spots < standings.rows.length ? spots : null;
}

export interface PublicStandingsGoalsLeader {
  readonly value: number;
  readonly teamNames: readonly string[];
  readonly perMatch: number | null;
}

export interface PublicStandingsSummary {
  readonly leader: {
    readonly teamName: string;
    readonly points: number;
    readonly leadOverSecond: number | null;
  } | null;
  readonly bestAttack: PublicStandingsGoalsLeader | null;
  readonly bestDefense: PublicStandingsGoalsLeader | null;
  readonly officialMatches: number;
  readonly teamCount: number;
  /** More than one means groups: each group has its own leader in its table. */
  readonly tableCount: number;
}

/**
 * Derives the 4 KPI summary values for the public standings strip (`ProfileKpiGroup`).
 * Attack, defense and matches span every table; the leader only exists with a single table.
 */
export function publicStandingsSummary(
  standings: GetPublicStandingsResponse["standings"],
): PublicStandingsSummary {
  const tables = publicStandingsTables(standings);
  const rows = tables.flatMap((table) => table.rows);
  const only = tables.length === 1 ? tables[0] : undefined;
  const first = only?.rows[0] ?? null;
  const second = only?.rows[1] ?? null;
  const playedRows = rows.filter((row) => row.played > 0);
  const totalPlayed = rows.reduce((sum, row) => sum + row.played, 0);

  const pickGoalsLeader = (
    pick: (row: PublicStandingRowDto) => number,
    better: (candidate: number, current: number) => boolean,
  ): PublicStandingsGoalsLeader | null => {
    if (playedRows.length === 0) return null;
    let best = pick(playedRows[0]!);
    for (const row of playedRows.slice(1)) {
      const value = pick(row);
      if (better(value, best)) best = value;
    }
    const winners = playedRows.filter((row) => pick(row) === best);
    const single = winners.length === 1 ? winners[0] : null;
    return {
      value: best,
      teamNames: winners.map((row) => row.teamName),
      perMatch: single && single.played > 0 ? best / single.played : null,
    };
  };

  return {
    leader: first
      ? {
          teamName: first.teamName,
          points: first.points,
          leadOverSecond: second ? first.points - second.points : null,
        }
      : null,
    bestAttack: pickGoalsLeader(
      (row) => row.goalsFor,
      (candidate, current) => candidate > current,
    ),
    bestDefense: pickGoalsLeader(
      (row) => row.goalsAgainst,
      (candidate, current) => candidate < current,
    ),
    officialMatches: Math.floor(totalPlayed / 2),
    teamCount: rows.length,
    tableCount: tables.length,
  };
}

export interface PublicRankingSummary {
  readonly leader: {
    readonly playerName: string;
    readonly teamName: string | null;
    readonly value: number;
    readonly lead: number | null;
  } | null;
  readonly runnerUp: {
    readonly playerName: string;
    readonly teamName: string | null;
  } | null;
  readonly playerCount: number;
  readonly teamCount: number;
  readonly bestPerMatch: {
    readonly playerName: string;
    readonly teamName: string | null;
    readonly rate: number;
  } | null;
}

export function rankingUsesPerMatchRate(kind: PublicRankingKindDto): boolean {
  return kind !== "rating";
}

function rankingLead(first: number, second: number) {
  // Match Intl rounding at display precision, with a locale-independent decimal separator.
  const metric = getNumberFormat("en", { maximumFractionDigits: 2, useGrouping: false });
  const difference = Number(metric.format(first)) - Number(metric.format(second));
  return Number(difference.toFixed(2));
}

/** Compare the displayed metrics without inferring a shared rank or a change of position. */
export function rankingComparisonLabel(
  value: number,
  next: { readonly playerName: string; readonly value: number },
  number: Intl.NumberFormat,
  t: Translator,
) {
  const player = next.playerName;
  const lead = rankingLead(value, next.value);
  if (lead === 0) return t("portal.rankings.sameValue", { player });
  return lead > 0 ? t("portal.rankings.ahead", { value: number.format(lead), player }) : null;
}

export function publicRankingSummary(
  ranking: GetPublicRankingResponse["ranking"],
): PublicRankingSummary {
  const { kind, rows } = ranking;
  const first = rows[0] ?? null;
  const second = rows[1] ?? null;
  const teams = new Set(
    rows.map((row) => row.teamName).filter((name): name is string => name !== null),
  );

  let bestPerMatch: PublicRankingSummary["bestPerMatch"] = null;
  if (rankingUsesPerMatchRate(kind)) {
    for (const row of rows) {
      if (row.matchesPlayed <= 0) continue;
      const rate = row.value / row.matchesPlayed;
      if (bestPerMatch === null || rate > bestPerMatch.rate) {
        bestPerMatch = { playerName: row.playerName, teamName: row.teamName, rate };
      }
    }
  }

  return {
    leader: first
      ? {
          playerName: first.playerName,
          teamName: first.teamName,
          value: first.value,
          lead: second ? rankingLead(first.value, second.value) : null,
        }
      : null,
    runnerUp: second ? { playerName: second.playerName, teamName: second.teamName } : null,
    playerCount: rows.length,
    teamCount: teams.size,
    bestPerMatch,
  };
}

// Keep server, browser, caption and downloaded table on the same projection timestamp.
export function standingsTimestamp(iso: string, locale: string) {
  return (
    getDateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      hourCycle: "h23",
      timeZone: "UTC",
    }).format(new Date(iso)) + " UTC"
  );
}
