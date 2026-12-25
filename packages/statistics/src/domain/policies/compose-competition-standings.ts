import type { CompetitionId, OrganizationId } from "@futrob/shared-kernel";
import {
  COMPETITION_STANDING_FORMULA_VERSION,
  COMPETITION_STANDING_SWISS_FORMULA_VERSION,
  standingTableKey,
  type CompetitionStandingFormulaVersion,
  type CompetitionStandingSnapshot,
  type CompetitionStandingTable,
} from "../entities/competition-standing-snapshot.ts";
import type { CompetitionStandingStructure } from "../ports/competition-standing-structure-reader.port.ts";
import type {
  CompetitionSwissProgress,
  CompetitionSwissStandingContext,
} from "../ports/competition-standing-context-reader.port.ts";
import { applySwissStandings } from "./apply-swiss-standings.ts";

export interface CompetitionStandingsTable extends CompetitionStandingTable {
  /**
   * Places a later stage draws from this table; null without a cut, or on a stage-less table
   * when the fixture has several tables.
   */
  readonly qualifyingSpots: number | null;
}

/** What every surface shows: the stored tables, with the Swiss table and the cuts applied. */
export interface CompetitionStandings {
  readonly competitionId: CompetitionId;
  readonly organizationId: OrganizationId;
  readonly formulaVersion:
    | CompetitionStandingFormulaVersion
    | typeof COMPETITION_STANDING_SWISS_FORMULA_VERSION;
  readonly tables: readonly CompetitionStandingsTable[];
  readonly sourceRevisionMax: number;
  readonly updatedAt: Date;
  /** Round progress of a Swiss fixture; null in every other format. */
  readonly swiss: CompetitionSwissProgress | null;
}

/**
 * Reads the official standings the same way for the organization and the public portal.
 * Without a stored snapshot a Swiss competition still has a table once a settled round
 * credited a bye (ADR-0027, #359); every other competition has none.
 */
export function composeCompetitionStandings(input: {
  readonly competitionId: CompetitionId;
  readonly organizationId: OrganizationId;
  readonly snapshot: CompetitionStandingSnapshot | null;
  readonly structure: CompetitionStandingStructure | null;
  readonly swiss: CompetitionSwissStandingContext | null;
  readonly now: Date;
}): CompetitionStandings | null {
  const { snapshot, structure, swiss } = input;
  if (!snapshot && !(swiss && swiss.byesByTeam.size > 0)) return null;

  const stored = snapshot?.tables ?? [];
  const tables = swiss ? withSwissTable(stored, structure, swiss) : stored;
  const structureTables = structure?.tables ?? [];
  const spots = new Map(
    structureTables.map((table) => [standingTableKey(table), table.qualifyingSpots]),
  );
  // A stage-less table (stored before #359, or before the fixture existed) only maps onto a
  // fixture with a single table; with several groups its cut is unknown until it is rebuilt.
  const stageLessSpots =
    structureTables.length === 1 ? (structureTables[0]?.qualifyingSpots ?? null) : null;

  return {
    competitionId: input.competitionId,
    organizationId: input.organizationId,
    formulaVersion: swiss
      ? COMPETITION_STANDING_SWISS_FORMULA_VERSION
      : (snapshot?.formulaVersion ?? COMPETITION_STANDING_FORMULA_VERSION),
    tables: tables.map((table) => ({
      ...table,
      qualifyingSpots:
        table.stageId === null ? stageLessSpots : (spots.get(standingTableKey(table)) ?? null),
    })),
    sourceRevisionMax: snapshot?.sourceRevisionMax ?? 0,
    updatedAt: snapshot?.updatedAt ?? input.now,
    swiss: swiss
      ? {
          roundsTotal: swiss.roundsTotal,
          roundsCompleted: swiss.roundsCompleted,
          currentRound: swiss.currentRound,
          isFinal: swiss.isFinal,
        }
      : null,
  };
}

/**
 * A Swiss fixture has one table stage. A snapshot stored before #359 has one stage-less table
 * holding the same rows, so either is the base the Swiss order is applied to.
 */
function withSwissTable(
  stored: readonly CompetitionStandingTable[],
  structure: CompetitionStandingStructure | null,
  context: CompetitionSwissStandingContext,
): readonly CompetitionStandingTable[] {
  const stage = structure?.tables.find((table) => table.stageKind === "swiss");
  const index = stored.findIndex((table) => table.stageKind === "swiss" || table.stageId === null);
  const base: CompetitionStandingTable = stored[index] ?? {
    stageId: stage?.stageId ?? null,
    stageKind: stage ? "swiss" : null,
    stageOrder: stage?.stageOrder ?? 0,
    groupId: null,
    groupLabel: null,
    rows: [],
  };
  const rows = applySwissStandings(base.rows, context);
  const others = stored.filter((_table, position) => position !== index);
  return rows.length === 0 ? others : [{ ...base, rows }, ...others];
}
