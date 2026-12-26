import type {
  Competition,
  CompetitionDraft,
  CompetitionRepository,
  CompetitionRules,
  CompetitionStatus,
} from "@futrob/competitions";
import { DEFAULT_TEAM_RANGE } from "@futrob/competitions";
import {
  calendarDate,
  coverColumns,
  rehydrateCover,
} from "@/adapters/competitions/competition-profile-columns.ts";
import { rehydrateRules } from "@/adapters/competitions/competition-rules-row.ts";
import {
  competitionExploreListingSchema,
  competitionFormatSchema,
  competitionPlatformSchema,
  competitionRegionSchema,
  competitionResultSourceSchema,
  competitionStatusSchema,
} from "@futrob/api-contracts";
import {
  asActorId,
  asCompetitionId,
  asOrganizationId,
  Panic,
  type CompetitionId,
  type OrganizationId,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import {
  findCompetitionNamesByIds,
  listCompetitionNames,
} from "@/adapters/competitions/competition-names.query.ts";
import { pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import {
  getPgExecutor,
  joinOrRunInPgTransaction,
  type PgExecutor,
} from "@/adapters/persistence/pg-transaction.ts";

export class PostgresCompetitionRepository implements CompetitionRepository {
  constructor(private readonly pool: Pool) {}

  saveDraft(draft: CompetitionDraft): Promise<CompetitionDraft> {
    return joinOrRunInPgTransaction(this.pool, () =>
      this.writeDraft(getPgExecutor(this.pool), draft),
    );
  }

  async updateDraft(draft: CompetitionDraft): Promise<CompetitionDraft | null> {
    return joinOrRunInPgTransaction(this.pool, async () => {
      const executor = getPgExecutor(this.pool);
      // Locks the row, so a concurrent delete either runs first (no row) or waits for this edit.
      const result = await executor.query(
        `UPDATE competitions SET
           name = $3, game_edition = $4, platform = $5, region = $6, time_zone = $7, format = $8,
           min_teams = $9, max_teams = $10, starts_on = $11, ends_on = $12, cover_kind = $13,
           cover_value = $14, updated_at = $15, result_source = $16,
           manual_player_stats_enabled = $17
         WHERE id = $1 AND organization_id = $2 AND status = 'draft'
         RETURNING *`,
        [
          draft.competition.id,
          draft.competition.organizationId,
          draft.competition.name,
          draft.competition.gameEdition,
          draft.competition.platform,
          draft.competition.region,
          draft.competition.timeZone,
          draft.competition.format,
          draft.competition.teams.min,
          draft.competition.teams.max,
          draft.competition.schedule.startsOn,
          draft.competition.schedule.endsOn,
          ...coverColumns(draft.competition.cover),
          draft.competition.updatedAt.toISOString(),
          draft.competition.resultSource,
          draft.competition.manualPlayerStatsEnabled,
        ],
      );
      if (!result.rows[0]) return null;
      return this.writeRules(executor, rehydrateCompetition(result.rows[0]), draft);
    });
  }

  private async writeDraft(
    executor: PgExecutor,
    draft: CompetitionDraft,
  ): Promise<CompetitionDraft> {
    const competitionResult = await executor.query(
      `INSERT INTO competitions (
         id, organization_id, name, status, modality, game_edition, platform, region,
         time_zone, format, created_by_actor_id, creation_key, created_at, updated_at,
         min_teams, max_teams, starts_on, ends_on, cover_kind, cover_value,
         result_source, manual_player_stats_enabled
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
         $19, $20, $21, $22)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         game_edition = EXCLUDED.game_edition,
         platform = EXCLUDED.platform,
         region = EXCLUDED.region,
         time_zone = EXCLUDED.time_zone,
         format = EXCLUDED.format,
         min_teams = EXCLUDED.min_teams,
         max_teams = EXCLUDED.max_teams,
         starts_on = EXCLUDED.starts_on,
         ends_on = EXCLUDED.ends_on,
         cover_kind = EXCLUDED.cover_kind,
         cover_value = EXCLUDED.cover_value,
         result_source = EXCLUDED.result_source,
         manual_player_stats_enabled = EXCLUDED.manual_player_stats_enabled,
         updated_at = EXCLUDED.updated_at
       WHERE competitions.status = 'draft' AND competitions.organization_id = EXCLUDED.organization_id
       RETURNING *`,
      [
        draft.competition.id,
        draft.competition.organizationId,
        draft.competition.name,
        draft.competition.status,
        draft.competition.modality,
        draft.competition.gameEdition,
        draft.competition.platform,
        draft.competition.region,
        draft.competition.timeZone,
        draft.competition.format,
        draft.competition.createdByActorId,
        draft.competition.creationKey ?? null,
        draft.competition.createdAt.toISOString(),
        draft.competition.updatedAt.toISOString(),
        draft.competition.teams.min,
        draft.competition.teams.max,
        draft.competition.schedule.startsOn,
        draft.competition.schedule.endsOn,
        ...coverColumns(draft.competition.cover),
        draft.competition.resultSource,
        draft.competition.manualPlayerStatsEnabled,
      ],
    );
    if (!competitionResult.rows[0]) throw new Panic("Cannot save a competition that left draft");
    return this.writeRules(executor, rehydrateCompetition(competitionResult.rows[0]), draft);
  }

  private async writeRules(
    executor: PgExecutor,
    competition: Competition,
    draft: CompetitionDraft,
  ): Promise<CompetitionDraft> {
    const rulesResult = await executor.query(
      `INSERT INTO competition_rules (
         competition_id, version, regular_stage, knockout_stage, away_goals_enabled,
         max_roster_size, ranking_minimum_matches, ranking_minimum_team_minutes_ratio, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (competition_id, version) DO UPDATE SET
         regular_stage = EXCLUDED.regular_stage,
         knockout_stage = EXCLUDED.knockout_stage,
         away_goals_enabled = EXCLUDED.away_goals_enabled,
         max_roster_size = EXCLUDED.max_roster_size,
         ranking_minimum_matches = EXCLUDED.ranking_minimum_matches,
         ranking_minimum_team_minutes_ratio = EXCLUDED.ranking_minimum_team_minutes_ratio
       RETURNING *`,
      [
        competition.id,
        draft.rules.version,
        draft.rules.regularStage,
        draft.rules.knockoutStage,
        draft.rules.awayGoalsEnabled,
        draft.rules.maxRosterSize,
        draft.rules.rankingEligibility?.minimumMatches ?? null,
        draft.rules.rankingEligibility?.minimumTeamMinutesRatio ?? null,
        draft.rules.createdAt.toISOString(),
      ],
    );
    return { competition, rules: rehydrateRules(rulesResult.rows[0]) };
  }

  async publish(draft: CompetitionDraft): Promise<CompetitionDraft> {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE competitions
       SET status = 'published', updated_at = $3
       WHERE id = $1 AND organization_id = $2 AND status IN ('draft', 'registration')
       RETURNING *`,
      [
        draft.competition.id,
        draft.competition.organizationId,
        draft.competition.updatedAt.toISOString(),
      ],
    );
    if (!result.rows[0]) return draft;
    return { ...draft, competition: rehydrateCompetition(result.rows[0]) };
  }

  async saveCover(draft: CompetitionDraft): Promise<CompetitionDraft> {
    const [coverKind, coverValue] = coverColumns(draft.competition.cover);
    const result = await getPgExecutor(this.pool).query(
      `UPDATE competitions
       SET cover_kind = $3, cover_value = $4, updated_at = $5
       WHERE id = $1 AND organization_id = $2
       RETURNING *`,
      [
        draft.competition.id,
        draft.competition.organizationId,
        coverKind,
        coverValue,
        draft.competition.updatedAt.toISOString(),
      ],
    );
    if (!result.rows[0]) return draft;
    return { ...draft, competition: rehydrateCompetition(result.rows[0]) };
  }

  async saveExploreListing(draft: CompetitionDraft): Promise<CompetitionDraft> {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE competitions
       SET explore_listing = $3, updated_at = $4
       WHERE id = $1 AND organization_id = $2
       RETURNING *`,
      [
        draft.competition.id,
        draft.competition.organizationId,
        draft.competition.exploreListing,
        draft.competition.updatedAt.toISOString(),
      ],
    );
    if (!result.rows[0]) return draft;
    return { ...draft, competition: rehydrateCompetition(result.rows[0]) };
  }

  async changeStatus(
    draft: CompetitionDraft,
    expected: CompetitionStatus,
  ): Promise<CompetitionDraft | null> {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE competitions
       SET status = $3, updated_at = $4
       WHERE id = $1 AND organization_id = $2 AND status = $5
       RETURNING *`,
      [
        draft.competition.id,
        draft.competition.organizationId,
        draft.competition.status,
        draft.competition.updatedAt.toISOString(),
        expected,
      ],
    );
    if (!result.rows[0]) return null;
    return { ...draft, competition: rehydrateCompetition(result.rows[0]) };
  }

  async deleteDraft(organizationId: OrganizationId, competitionId: CompetitionId) {
    const result = await getPgExecutor(this.pool).query(
      `DELETE FROM competitions WHERE id = $1 AND organization_id = $2 AND status = 'draft'`,
      [competitionId, organizationId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async findById(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<CompetitionDraft | null> {
    return this.findOne(`WHERE c.organization_id = $1 AND c.id = $2`, [
      organizationId,
      competitionId,
    ]);
  }

  async findByIds(
    refs: Parameters<CompetitionRepository["findByIds"]>[0],
  ): Promise<ReadonlyMap<CompetitionId, CompetitionDraft>> {
    if (refs.length === 0) return new Map();
    const drafts = await this.findMany(
      `WHERE (c.organization_id, c.id) IN (SELECT * FROM UNNEST($1::text[], $2::text[]))`,
      [refs.map((ref) => ref.organizationId), refs.map((ref) => ref.competitionId)],
    );
    return new Map(drafts.map((draft) => [draft.competition.id, draft]));
  }

  async findByCreationKey(creationKey: string): Promise<CompetitionDraft | null> {
    return this.findOne(`WHERE c.creation_key = $1`, [creationKey]);
  }

  async findRulesByCompetitionId(competitionId: CompetitionId): Promise<CompetitionRules | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT competition_id, version, regular_stage, knockout_stage, away_goals_enabled,
              max_roster_size, ranking_minimum_matches, ranking_minimum_team_minutes_ratio,
              created_at
       FROM competition_rules
       WHERE competition_id = $1 AND version = 1`,
      [competitionId],
    );
    return result.rows[0] ? rehydrateRules(result.rows[0]) : null;
  }

  async listByOrganization(organizationId: OrganizationId): Promise<Competition[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, name, status, modality, game_edition, platform, region,
              time_zone, format, created_by_actor_id, creation_key, created_at, updated_at,
              min_teams, max_teams, starts_on, ends_on, cover_kind, cover_value, explore_listing,
              result_source, manual_player_stats_enabled
       FROM competitions
       WHERE organization_id = $1
       ORDER BY updated_at DESC`,
      [organizationId],
    );
    return result.rows.map((row) => rehydrateCompetition(row));
  }

  listNamesByOrganization(organizationId: OrganizationId, limit: number, after?: CompetitionId) {
    return listCompetitionNames(getPgExecutor(this.pool), { organizationId, limit, after });
  }

  findNamesByIds(refs: Parameters<CompetitionRepository["findNamesByIds"]>[0]) {
    return findCompetitionNamesByIds(getPgExecutor(this.pool), refs);
  }

  private async findOne(
    where: string,
    values: readonly unknown[],
  ): Promise<CompetitionDraft | null> {
    return (await this.findMany(where, values))[0] ?? null;
  }

  private async findMany(
    where: string,
    values: readonly unknown[],
  ): Promise<readonly CompetitionDraft[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT c.*,
              r.version AS rules_version,
              r.regular_stage,
              r.knockout_stage,
              r.away_goals_enabled,
              r.max_roster_size,
              r.ranking_minimum_matches,
              r.ranking_minimum_team_minutes_ratio,
              r.created_at AS rules_created_at
       FROM competitions c
       INNER JOIN competition_rules r ON r.competition_id = c.id AND r.version = 1
       ${where}`,
      [...values],
    );
    return result.rows.map((row) => ({
      competition: rehydrateCompetition(row),
      rules: rehydrateRules({
        competition_id: row.id,
        version: row.rules_version,
        regular_stage: row.regular_stage,
        knockout_stage: row.knockout_stage,
        away_goals_enabled: row.away_goals_enabled,
        max_roster_size: row.max_roster_size,
        ranking_minimum_matches: row.ranking_minimum_matches,
        ranking_minimum_team_minutes_ratio: row.ranking_minimum_team_minutes_ratio,
        created_at: row.rules_created_at,
      }),
    }));
  }
}

export interface CompetitionRow {
  id: string;
  organization_id: string;
  name: string;
  status: string;
  modality?: string;
  game_edition: string;
  platform: string;
  region: string;
  time_zone: string;
  format: string;
  created_by_actor_id: string;
  creation_key: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  min_teams?: number;
  max_teams?: number | null;
  starts_on?: Date | string | null;
  ends_on?: Date | string | null;
  cover_kind?: string;
  cover_value?: string;
  explore_listing: string;
  result_source: string;
  manual_player_stats_enabled: boolean;
}

export function rehydrateCompetition(row: CompetitionRow): Competition {
  return {
    id: asCompetitionId(row.id),
    organizationId: asOrganizationId(row.organization_id),
    name: row.name,
    status: competitionStatusSchema.parse(row.status),
    modality: "fc-clubs",
    exploreListing: competitionExploreListingSchema.parse(row.explore_listing),
    resultSource: competitionResultSourceSchema.parse(row.result_source),
    manualPlayerStatsEnabled: row.manual_player_stats_enabled,
    gameEdition: row.game_edition,
    platform: competitionPlatformSchema.parse(row.platform),
    region: competitionRegionSchema.parse(row.region),
    timeZone: row.time_zone,
    format: competitionFormatSchema.parse(row.format),
    createdByActorId: asActorId(row.created_by_actor_id),
    creationKey: row.creation_key ?? undefined,
    teams: { min: row.min_teams ?? DEFAULT_TEAM_RANGE.min, max: row.max_teams ?? null },
    schedule: { startsOn: calendarDate(row.starts_on), endsOn: calendarDate(row.ends_on) },
    cover: rehydrateCover(row.organization_id, row.cover_kind, row.cover_value),
    createdAt: pgTimestampSchema.parse(row.created_at),
    updatedAt: pgTimestampSchema.parse(row.updated_at),
  };
}
