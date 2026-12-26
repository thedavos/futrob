import {
  getCompetitionRankingsResponseSchema,
  getCompetitionStandingsResponseSchema,
  getCompetitionTeamStatisticsResponseSchema,
  getTeamPerformanceRankingResponseSchema,
  type CompetitionStandingSnapshotDto,
  type RankingSnapshotDto,
} from "@futrob/api-contracts";
import {
  competitionDataSource,
  unavailableRankingKinds,
  type StatisticsDataSource,
} from "@futrob/analytics";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import {
  asCompetitionId,
  asOrganizationId,
  asTeamId,
  TaggedError,
  type CompetitionId,
  type OrganizationId,
} from "@futrob/shared-kernel";
import { TEAM_PERMISSION } from "@futrob/teams";
import {
  COMPETITION_STANDING_FORMULA_VERSION,
  LEGACY_COMPETITION_STANDING_FORMULA_VERSION,
  type CompetitionStandings,
} from "@futrob/statistics";
import type { AppDeps } from "@/app.ts";
import {
  apiErrorResponse,
  failureToHttp,
  isHttpMappableFailure,
  validationErrorResponse,
} from "@/http/errors.ts";
import type { createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import {
  getCompetitionRankingsRoute,
  getCompetitionStandingsRoute,
  getCompetitionTeamStatisticsRoute,
  getTeamPerformanceRankingRoute,
} from "@/http/openapi/routes/statistics.ts";
import {
  enrichRankingSnapshotsWithNames,
  sliceRankingSnapshotRows,
} from "@/http/routes/competition-rankings-enrichment.ts";
import { invalidCursorResponse } from "@/http/routes/cursor-pagination.ts";
import { jsonResponse } from "@/utils/http-response.ts";

export function registerCompetitionStatisticsRoutes(
  secured: ReturnType<typeof createServiceOpenApiRouter>,
  deps: AppDeps,
): void {
  secured.openapi(getTeamPerformanceRankingRoute, async (c) => {
    const params = c.req.valid("param");
    const organizationId = asOrganizationId(params.organizationId);
    const competitionId = asCompetitionId(params.competitionId);
    try {
      const ranking = await deps.modules.statistics.useCases.getTeamPerformanceRanking.execute({
        actorId: c.get("actorId"),
        organizationId,
        competitionId,
      });
      return jsonResponse(
        getTeamPerformanceRankingResponseSchema.parse({
          ranking: ranking ? { ...ranking, updatedAt: ranking.updatedAt.toISOString() } : null,
          dataSource: await readDataSource(deps, organizationId, competitionId, "team"),
        }),
      );
    } catch (error) {
      if (TaggedError.is(error) && isHttpMappableFailure(error)) return failureToHttp(error);
      throw error;
    }
  });

  secured.openapi(getCompetitionStandingsRoute, async (c) => {
    const params = c.req.valid("param");
    const organizationId = asOrganizationId(params.organizationId);
    const competitionId = asCompetitionId(params.competitionId);
    const actorId = c.get("actorId");
    let standings;
    try {
      standings = await deps.modules.statistics.useCases.getCompetitionStandings.execute({
        actorId,
        organizationId,
        competitionId,
      });
    } catch (error) {
      if (TaggedError.is(error) && isHttpMappableFailure(error)) {
        return failureToHttp(error);
      }
      throw error;
    }
    let teamNameById = new Map<string, string>();
    if (standings) {
      const teamIds = [
        ...new Set(
          standings.tables.flatMap((table) => table.rows.map((row) => asTeamId(row.teamId))),
        ),
      ];
      if (teamIds.length > 0) {
        // Preserve ADR-0017 team-management visibility: require participantsRead on the
        // competition and rosterRead per team so rival names never leak into standings.
        const participantsDecision = await deps.modules.authorization.port.decide({
          actorId,
          permission: COMPETITION_PERMISSION.participantsRead,
          scope: { organizationId, competitionId },
        });
        if (participantsDecision.allowed) {
          const rosterDecisions = await deps.modules.authorization.port.decideEach({
            actorId,
            permission: TEAM_PERMISSION.rosterRead,
            scopes: teamIds.map((teamId) => ({
              organizationId,
              competitionId,
              teamId,
            })),
          });
          const visibleTeamIds = teamIds.filter(
            (_teamId, index) => rosterDecisions[index]?.allowed === true,
          );
          if (visibleTeamIds.length > 0) {
            const teams = await deps.modules.teams.repositories.teams.findByIds(
              organizationId,
              visibleTeamIds,
            );
            teamNameById = new Map(teams.map((team) => [team.id, team.name]));
          }
        }
      }
    }
    const tablesWithNames = standings
      ? standings.tables.map((table) => ({
          ...table,
          rows: table.rows.map((row) => ({
            ...row,
            teamName: teamNameById.get(row.teamId) ?? null,
          })),
        }))
      : [];
    return jsonResponse(
      getCompetitionStandingsResponseSchema.parse({
        standings: standings
          ? {
              competitionId: standings.competitionId,
              organizationId: standings.organizationId,
              formulaVersion: wireStandingFormulaVersion(standings.formulaVersion),
              tables: tablesWithNames,
              // Deprecated mirrors of the first table for clients that predate `tables` (#359).
              rows: tablesWithNames[0]?.rows ?? [],
              sourceRevisionMax: standings.sourceRevisionMax,
              updatedAt: standings.updatedAt.toISOString(),
              playoffSpots: tablesWithNames[0]?.qualifyingSpots ?? null,
              swiss: standings.swiss,
            }
          : null,
      }),
    );
  });

  secured.openapi(getCompetitionTeamStatisticsRoute, async (c) => {
    const params = c.req.valid("param");
    const organizationId = asOrganizationId(params.organizationId);
    const competitionId = asCompetitionId(params.competitionId);
    let teams;
    try {
      teams = await deps.modules.statistics.useCases.getCompetitionTeamStatistics.execute({
        actorId: c.get("actorId"),
        organizationId,
        competitionId,
      });
    } catch (error) {
      if (TaggedError.is(error) && isHttpMappableFailure(error)) {
        return failureToHttp(error);
      }
      throw error;
    }
    return jsonResponse(
      getCompetitionTeamStatisticsResponseSchema.parse({
        teams: teams.map((stats) => ({
          teamId: stats.teamId,
          competitionId: stats.competitionId,
          organizationId: stats.organizationId,
          matchesPlayed: stats.matchesPlayed,
          minutes: stats.minutes,
          totals: stats.totals,
          averages: stats.averages,
          per90: stats.per90,
          partial: stats.partial,
          sourceRevisionMax: stats.sourceRevisionMax,
          updatedAt: stats.updatedAt.toISOString(),
        })),
        dataSource: await readDataSource(deps, organizationId, competitionId, "team"),
      }),
    );
  });

  secured.openapi(getCompetitionRankingsRoute, async (c) => {
    const actorId = c.get("actorId");
    const params = c.req.valid("param");
    const organizationId = asOrganizationId(params.organizationId);
    const competitionId = asCompetitionId(params.competitionId);
    const query = c.req.valid("query");
    if (query.cursor !== undefined && query.kind === undefined) {
      return validationErrorResponse([
        {
          code: "custom",
          path: ["kind"],
          message: "kind is required when cursor is provided",
        },
      ]);
    }
    let rankings;
    try {
      rankings = await deps.modules.statistics.useCases.getCompetitionRankings.execute(
        query.kind === undefined
          ? { actorId, organizationId, competitionId }
          : {
              actorId,
              organizationId,
              competitionId,
              kind: query.kind,
            },
      );
    } catch (error) {
      if (TaggedError.is(error) && isHttpMappableFailure(error)) {
        return failureToHttp(error);
      }
      throw error;
    }

    const sliced: {
      readonly snapshot: (typeof rankings)[number];
      readonly rows: (typeof rankings)[number]["rows"];
      readonly nextCursor?: string | null;
    }[] = [];
    for (const snapshot of rankings) {
      const page = sliceRankingSnapshotRows({
        organizationId,
        competitionId,
        snapshot,
        limit: query.limit,
        cursor: query.cursor,
      });
      if (page.kind === "invalid_cursor") return invalidCursorResponse();
      if (page.kind === "stale_cursor") {
        return apiErrorResponse(409, {
          code: "statistics.ranking_cursor_stale",
          messageKey: "errors.statistics.ranking_cursor_stale",
        });
      }
      sliced.push({ snapshot, rows: page.rows, nextCursor: page.nextCursor });
    }
    if (query.cursor !== undefined && rankings.length === 0) {
      return invalidCursorResponse();
    }

    const enriched = await enrichRankingSnapshotsWithNames({
      deps,
      actorId,
      organizationId,
      competitionId,
      snapshots: sliced,
    });
    const isSingleKindPaginated =
      query.kind !== undefined && (query.limit !== undefined || query.cursor !== undefined);
    const topNextCursor = isSingleKindPaginated ? (enriched[0]?.nextCursor ?? null) : undefined;

    const wireRankings: RankingSnapshotDto[] = enriched.map(
      ({ snapshot, rows, namesRestricted, nextCursor }) => {
        const entry: RankingSnapshotDto = {
          competitionId: snapshot.competitionId,
          organizationId: snapshot.organizationId,
          kind: snapshot.kind,
          formulaVersion: snapshot.formulaVersion,
          eligibility: snapshot.eligibility,
          rows: [...rows],
          sourceRevisionMax: snapshot.sourceRevisionMax,
          updatedAt: snapshot.updatedAt.toISOString(),
          namesRestricted,
        };
        if (nextCursor !== undefined) entry.nextCursor = nextCursor;
        return entry;
      },
    );

    const dataSource = await readDataSource(deps, organizationId, competitionId, "player");
    return jsonResponse(
      getCompetitionRankingsResponseSchema.parse({
        rankings: wireRankings,
        ...(topNextCursor !== undefined && { nextCursor: topNextCursor }),
        ...(dataSource && {
          dataSource: { ...dataSource, unavailableKinds: unavailableRankingKinds(dataSource) },
        }),
      }),
    );
  });
}

/** What the competition's source can measure; callers authorized the read already. */
async function readDataSource(
  deps: AppDeps,
  organizationId: OrganizationId,
  competitionId: CompetitionId,
  subject: "player" | "team",
): Promise<StatisticsDataSource | undefined> {
  const draft = await deps.modules.competitions.repository.findById(organizationId, competitionId);
  return draft ? competitionDataSource(draft.competition, subject) : undefined;
}

/**
 * `/v1` publishes the scoring formula, which #359 did not change: the `points-gd-gf-v2`
 * storage layout (one table per stage and group) is read back as `points-gd-gf-v1`, the value
 * installed clients accept. Swiss keeps its own formula.
 */
function wireStandingFormulaVersion(
  version: CompetitionStandings["formulaVersion"],
): CompetitionStandingSnapshotDto["formulaVersion"] {
  return version === COMPETITION_STANDING_FORMULA_VERSION
    ? LEGACY_COMPETITION_STANDING_FORMULA_VERSION
    : version;
}
