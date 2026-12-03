import type {
  CompetitionStandingRow,
  CompetitionStandingSnapshot,
  CompetitionStandingTable,
  PlayerStatisticPartialFlags,
  PlayerStatisticRates,
  PlayerStatisticTotals,
  RankingEligibilityConfig,
  RankingKind,
  RankingRow,
  RankingSnapshot,
  StandingResolutionMode,
  TeamCompetitionStats,
  TeamCorrelationStatus,
  TeamMatchContribution,
  TeamMatchSide,
} from "@futrob/statistics";
import {
  COMPETITION_STANDING_FORMULA_VERSION,
  competitionWideStandingTable,
  LEGACY_COMPETITION_STANDING_FORMULA_VERSION,
  RANKING_FORMULA_VERSION,
} from "@futrob/statistics";
import {
  competitionStandingRowSchema,
  standingFormSchema,
  teamStatisticPartialFlagsSchema,
  teamStatisticRatesSchema,
  teamStatisticTotalsSchema,
  rankingEligibilitySchema,
  rankingKindSchema,
  rankingRowSchema,
} from "@futrob/api-contracts";
import { asCompetitionId, asEncounterId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import { z } from "zod";
import { parseJsonColumn } from "@/adapters/persistence/parse-json-column.ts";
import {
  nullableNumber,
  parseDate,
  parseJsonRecord,
  parseOfficialSlot,
} from "@/adapters/statistics/postgres-row-parsers.ts";

export interface TeamContributionRow {
  readonly id: string;
  readonly official_result_id: string;
  readonly revision: number | string;
  readonly encounter_id: string;
  readonly competition_id: string;
  readonly organization_id: string;
  readonly official_slot: number | string;
  readonly team_id: string | null;
  readonly correlation_status: string;
  readonly side: string;
  readonly external_club_id: string | null;
  readonly goals_for: number | string;
  readonly goals_against: number | string;
  readonly platform: string | null;
  readonly game_edition: string | null;
  /** Absent before migration 0075. */
  readonly source?: string | null;
  readonly minutes_played: number | string | null;
  readonly goals: number | string | null;
  readonly assists: number | string | null;
  readonly shots: number | string | null;
  readonly pass_attempts: number | string | null;
  readonly passes_made: number | string | null;
  readonly tackle_attempts: number | string | null;
  readonly tackles_made: number | string | null;
  readonly saves: number | string | null;
  readonly yellow_cards: number | string | null;
  readonly red_cards: number | string | null;
  readonly is_mvp: boolean | null;
  readonly rating: number | string | null;
  readonly resolution_mode?: string | null;
}

export interface TeamCompetitionStatsRow {
  readonly team_id: string;
  readonly competition_id: string;
  readonly organization_id: string;
  readonly matches_played: number | string;
  readonly minutes: number | string;
  readonly totals: PlayerStatisticTotals | string;
  readonly averages: PlayerStatisticRates | string;
  readonly per90: PlayerStatisticRates | string;
  readonly partial: PlayerStatisticPartialFlags | string;
  readonly source_revision_max: number | string;
  readonly updated_at: string | Date;
}

export interface StandingSnapshotRow {
  readonly competition_id: string;
  readonly organization_id: string;
  readonly formula_version: string;
  /** The single table of formula v1. */
  readonly rows: CompetitionStandingRow[] | string;
  /** Every table since formula v2 (#359); `[]` on v1 rows. */
  readonly tables?: CompetitionStandingTable[] | string;
  readonly source_revision_max: number | string;
  readonly updated_at: string | Date;
}

export interface RankingSnapshotRow {
  readonly competition_id: string;
  readonly organization_id: string;
  readonly kind: string;
  readonly formula_version: string;
  readonly eligibility: RankingEligibilityConfig | string;
  readonly rows: RankingRow[] | string;
  readonly source_revision_max: number | string;
  readonly updated_at: string | Date;
}

export function rehydrateTeamContributions(
  rows: readonly TeamContributionRow[],
  historicalModeByEncounter: ReadonlyMap<string, StandingResolutionMode> = new Map(),
): TeamMatchContribution[] {
  return rows.map((row) =>
    rehydrateTeamContribution(row, historicalModeByEncounter.get(row.encounter_id)),
  );
}

export function rehydrateTeamContribution(
  row: TeamContributionRow,
  historicalResolutionMode?: StandingResolutionMode,
): TeamMatchContribution {
  const resolutionMode = encodedStandingResolutionMode(row) ?? historicalResolutionMode;
  if (resolutionMode === undefined) {
    throw new RangeError(
      `Cannot rehydrate team contribution ${row.id}: missing frozen resolutionMode and encounter stage rules`,
    );
  }
  return {
    id: row.id,
    officialResultId: row.official_result_id,
    revision: Number(row.revision),
    encounterId: asEncounterId(row.encounter_id),
    competitionId: asCompetitionId(row.competition_id),
    organizationId: asOrganizationId(row.organization_id),
    officialSlot: parseOfficialSlot(row.official_slot),
    resolutionMode,
    teamId: row.team_id === null ? null : asTeamId(row.team_id),
    correlationStatus: parseTeamCorrelationStatus(row.correlation_status),
    side: parseTeamSide(row.side),
    source: row.source === "administrative" ? "administrative" : "provider",
    externalClubId: row.external_club_id,
    goalsFor: Number(row.goals_for),
    goalsAgainst: Number(row.goals_against),
    platform: row.platform,
    gameEdition: row.game_edition,
    minutesPlayed: nullableNumber(row.minutes_played),
    goals: nullableNumber(row.goals),
    assists: nullableNumber(row.assists),
    shots: nullableNumber(row.shots),
    passAttempts: nullableNumber(row.pass_attempts),
    passesMade: nullableNumber(row.passes_made),
    tackleAttempts: nullableNumber(row.tackle_attempts),
    tacklesMade: nullableNumber(row.tackles_made),
    saves: nullableNumber(row.saves),
    yellowCards: nullableNumber(row.yellow_cards),
    redCards: nullableNumber(row.red_cards),
    isMvp: row.is_mvp,
    rating: nullableNumber(row.rating),
  };
}

export function rehydrateTeamCompetitionStats(row: TeamCompetitionStatsRow): TeamCompetitionStats {
  return {
    teamId: asTeamId(row.team_id),
    competitionId: asCompetitionId(row.competition_id),
    organizationId: asOrganizationId(row.organization_id),
    matchesPlayed: Number(row.matches_played),
    minutes: Number(row.minutes),
    totals: parseJsonRecord(teamStatisticTotalsSchema, row.totals),
    averages: parseJsonRecord(teamStatisticRatesSchema, row.averages),
    per90: parseJsonRecord(teamStatisticRatesSchema, row.per90),
    partial: parseJsonRecord(teamStatisticPartialFlagsSchema, row.partial),
    sourceRevisionMax: Number(row.source_revision_max),
    updatedAt: parseDate(row.updated_at),
  };
}

// Snapshots written before form existed have no `form`; they get one on the next projection or rebuild.
const storedStandingRowSchema = competitionStandingRowSchema.extend({
  form: standingFormSchema.default([]),
});

const storedStandingTableSchema = z.object({
  stageId: z.string().nullable(),
  stageKind: z.enum(["league", "groups", "swiss"]).nullable(),
  stageOrder: z.number().int(),
  groupId: z.string().nullable(),
  groupLabel: z.string().nullable(),
  rows: z.array(storedStandingRowSchema),
});

/**
 * A v1 snapshot holds one table that sums every official result, knockout included; it reads as
 * that table until a rebuild stores the v2 tables split by stage and group (#359).
 */
export function rehydrateStandingSnapshot(row: StandingSnapshotRow): CompetitionStandingSnapshot {
  const scope = {
    competitionId: asCompetitionId(row.competition_id),
    organizationId: asOrganizationId(row.organization_id),
    sourceRevisionMax: Number(row.source_revision_max),
    updatedAt: parseDate(row.updated_at),
  };
  switch (row.formula_version) {
    case LEGACY_COMPETITION_STANDING_FORMULA_VERSION:
      return {
        ...scope,
        formulaVersion: LEGACY_COMPETITION_STANDING_FORMULA_VERSION,
        tables: [competitionWideStandingTable(parseStandingRows(row.rows))],
      };
    case COMPETITION_STANDING_FORMULA_VERSION:
      return {
        ...scope,
        formulaVersion: COMPETITION_STANDING_FORMULA_VERSION,
        tables: parseJsonColumn(z.array(storedStandingTableSchema), row.tables ?? "[]").map(
          (table) => ({ ...table, rows: table.rows.map(withTeamId) }),
        ),
      };
    default:
      throw new RangeError(`Unsupported standings formula version: ${row.formula_version}`);
  }
}

function parseStandingRows(value: StandingSnapshotRow["rows"]): CompetitionStandingRow[] {
  return parseJsonColumn(z.array(storedStandingRowSchema), value).map(withTeamId);
}

function withTeamId(standing: z.infer<typeof storedStandingRowSchema>): CompetitionStandingRow {
  return { ...standing, teamId: asTeamId(standing.teamId) };
}

export function rehydrateRankingSnapshot(row: RankingSnapshotRow): RankingSnapshot {
  if (row.formula_version !== RANKING_FORMULA_VERSION) {
    throw new RangeError(`Unsupported rankings formula version: ${row.formula_version}`);
  }
  const kind = parseRankingKind(row.kind);
  const eligibility = parseJsonColumn(rankingEligibilitySchema, row.eligibility);
  const rows = parseJsonColumn(z.array(rankingRowSchema), row.rows).map((rankingRow) => ({
    ...rankingRow,
    teamId: rankingRow.teamId === null ? null : asTeamId(rankingRow.teamId),
  }));
  return {
    competitionId: asCompetitionId(row.competition_id),
    organizationId: asOrganizationId(row.organization_id),
    kind,
    formulaVersion: RANKING_FORMULA_VERSION,
    eligibility,
    rows,
    sourceRevisionMax: Number(row.source_revision_max),
    updatedAt: parseDate(row.updated_at),
  };
}

function parseRankingKind(value: string): RankingKind {
  return rankingKindSchema.parse(value);
}

function parseTeamCorrelationStatus(value: string): TeamCorrelationStatus {
  if (value === "matched" || value === "unmatched") return value;
  throw new RangeError(`Invalid team correlation status: ${value}`);
}

function parseTeamSide(value: string): TeamMatchSide {
  if (value === "home" || value === "away") return value;
  throw new RangeError(`Invalid team match side: ${value}`);
}

export function encodedStandingResolutionMode(
  row: TeamContributionRow,
): StandingResolutionMode | null {
  if (row.resolution_mode === "independent_matches" || row.resolution_mode === "aggregate_score") {
    return row.resolution_mode;
  }
  const suffix = row.id.split(":").at(-1);
  if (suffix === "independent_matches" || suffix === "aggregate_score") return suffix;
  return null;
}
