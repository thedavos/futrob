import type {
  CompetitionStandingRowDto,
  CompetitionStandingSnapshotDto,
  CompetitionStandingTableDto,
} from "@futrob/api-contracts";

/**
 * The tables to show, in the server's order: one per league, group or Swiss stage (#359).
 * A response from a server that predates `tables` reads as one table built from the
 * deprecated `rows` and `playoffSpots`.
 */
export function standingsTables(
  snapshot: CompetitionStandingSnapshotDto,
): readonly CompetitionStandingTableDto[] {
  if (snapshot.tables.length > 0) return snapshot.tables;
  if (snapshot.rows.length === 0) return [];
  return [
    {
      stageId: null,
      stageKind: null,
      stageOrder: 0,
      groupId: null,
      groupLabel: null,
      qualifyingSpots: snapshot.playoffSpots,
      rows: snapshot.rows,
    },
  ];
}

/** Stable React key of a table: its stage and group, never its position. */
export function standingsTableKey(table: CompetitionStandingTableDto): string {
  return `${table.stageId ?? "competition"}:${table.groupId ?? "all"}`;
}

/** Whether every table is empty, so the screen shows its empty state. */
export function standingsAreEmpty(snapshot: CompetitionStandingSnapshotDto | null): boolean {
  return !snapshot || standingsTables(snapshot).every((table) => table.rows.length === 0);
}

/** A standings row with its team name, as far as the client could resolve it. */
export type StandingsTableRow = {
  readonly row: CompetitionStandingRowDto;
  /** Null while names are unknown or when the team no longer resolves; never the id. */
  readonly teamName: string | null;
  /** Last row inside this table's qualifying places; the cut line goes below it. */
  readonly lastAboveCut: boolean;
};

/**
 * The server's order is the table's order: positions come from the snapshot, not a re-sort
 * here, so scoring and tiebreaks stay in `statistics`. Same rule as the web standings model.
 */
export function standingsTableRows(
  table: CompetitionStandingTableDto,
  teamNames: ReadonlyMap<string, string> | undefined,
): readonly StandingsTableRow[] {
  const cut = playoffCut(table);
  return table.rows.map((row, index) => ({
    row,
    teamName: row.teamName ?? teamNames?.get(row.teamId) ?? null,
    lastAboveCut: cut !== null && index === cut - 1,
  }));
}

/**
 * Extracts team names resolved server-side on standings rows (#406).
 * Returns `null` when rows came from an older API without `teamName`.
 */
export function standingsTeamNamesFromSnapshot(
  snapshot: CompetitionStandingSnapshotDto | null,
): ReadonlyMap<string, string> | null {
  if (!snapshot) return null;
  const rows = [...snapshot.rows, ...snapshot.tables.flatMap((table) => table.rows)];
  if (rows.length === 0) return new Map();
  if (rows.some((row) => row.teamName === undefined)) return null;
  const byId = new Map<string, string>();
  for (const row of rows) {
    if (row.teamName) byId.set(row.teamId, row.teamName);
  }
  return byId;
}

/** Qualifying places of one table when it has teams on both sides of the cut. */
export function playoffCut(table: CompetitionStandingTableDto): number | null {
  const spots = table.qualifyingSpots;
  return spots !== null && table.rows.length > spots ? spots : null;
}

/** Where a Swiss table stands. Null in every other format. */
export type SwissStandingsProgress =
  | { readonly kind: "final" }
  | { readonly kind: "round"; readonly current: number; readonly total: number }
  | { readonly kind: "between"; readonly completed: number; readonly total: number };

export function swissStandingsProgress(
  swiss: CompetitionStandingSnapshotDto["swiss"],
): SwissStandingsProgress | null {
  if (!swiss) return null;
  if (swiss.isFinal) return { kind: "final" };
  return swiss.currentRound === null
    ? { kind: "between", completed: swiss.roundsCompleted, total: swiss.roundsTotal }
    : { kind: "round", current: swiss.currentRound, total: swiss.roundsTotal };
}
