import type { Hono } from "hono";
import {
  getPublicBracketResponseSchema,
  getPublicCalendarResponseSchema,
  getPublicCompetitionResponseSchema,
  getPublicCoverResponseSchema,
  getPublicOrganizationResponseSchema,
  getPublicRankingResponseSchema,
  getPublicRulesResponseSchema,
  getPublicStandingsResponseSchema,
  getPublicTeamResponseSchema,
  getPublicTeamsResponseSchema,
  listPublicCompetitionsResponseSchema,
  publicCompetitionCoverPath,
  publicIncludes,
  publicOrganizationLogoPath,
  resolvePublicMediaResponseSchema,
} from "@futrob/api-contracts";
import {
  asPublicCompetitionKey,
  type PublicBracket,
  type PublicCalendarEntry,
  type PublicImage,
  type PublicStandingRow,
} from "@futrob/public-portal";
import type { AppDeps } from "@/app.ts";
import { DEFAULT_WEB_BASE_URL } from "@/config/env.ts";
import { failureToHttp } from "@/http/errors.ts";
import { createBffOpenApiRouter, createOpenApiRouter } from "@/http/openapi/router.ts";
import {
  getPublicBracketRoute,
  getPublicCalendarRoute,
  getPublicCompetitionRoute,
  getPublicCoverRoute,
  getPublicOrganizationRoute,
  getPublicRankingRoute,
  getPublicRulesRoute,
  getPublicStandingsRoute,
  getPublicTeamRoute,
  getPublicTeamsRoute,
  listPublicCompetitionsRoute,
  resolvePublicCompetitionCoverRoute,
  resolvePublicOrganizationLogoRoute,
} from "@/http/openapi/routes/public-portal.ts";
import { jsonResponse, publicJsonResponse } from "@/utils/http-response.ts";

/** A team page row is new, so it carries every opt-in field. */
const TEAM_PAGE_ROW_FIELDS: ReadonlySet<string> = new Set(["deductions", "team_refs"]);

const keyOf = (params: { readonly organizationSlug: string; readonly competitionKey: string }) =>
  asPublicCompetitionKey(params.organizationSlug, params.competitionKey);

/**
 * Anonymous reads of a published competition (ADR-0024). This router has no service-auth
 * middleware on purpose: it serves only allowlisted projections from `@futrob/public-portal`,
 * and every response body is re-parsed by a strict schema before it leaves.
 */
export function registerPublicPortalRoutes(app: Hono, deps: AppDeps): void {
  const router = createOpenApiRouter();
  const { publicPortal } = deps.modules;
  const webBaseUrl = (deps.webBaseUrl ?? DEFAULT_WEB_BASE_URL).replace(/\/+$/, "");
  /** Absolute URL of an uploaded image on the web's public media route, versioned by upload. */
  const mediaUrl = (path: string, image: PublicImage | null) =>
    image ? `${webBaseUrl}${path}?v=${encodeURIComponent(image.version)}` : null;

  router.openapi(listPublicCompetitionsRoute, async () => {
    const { competitions } = await publicPortal.listCompetitions.execute();
    return publicJsonResponse(
      listPublicCompetitionsResponseSchema.parse({
        competitions: competitions.map((item) => ({
          organizationSlug: item.organizationSlug,
          competitionKey: item.competitionKey,
          updatedAt: item.updatedAt.toISOString(),
        })),
      }),
    );
  });

  router.openapi(getPublicCompetitionRoute, async (c) => {
    const params = c.req.valid("param");
    const includes = publicIncludes(c.req.valid("query").include);
    const result = await publicPortal.getCompetition.execute({
      key: keyOf(params),
      includeProgress: includes.has("progress"),
      includeChampion: includes.has("champion"),
    });
    if (!result.isOk()) return failureToHttp(result.error);
    const { coverImage, progress, championName, ...portada } = result.value;
    // Older clients validate the portada strictly, so opt-in fields are sent only when asked for.
    const coverImageUrl = includes.has("cover")
      ? mediaUrl(
          publicCompetitionCoverPath(params.organizationSlug, params.competitionKey),
          coverImage,
        )
      : undefined;
    const competitionWire: typeof portada & {
      coverImageUrl?: string | null;
      progress?: typeof progress;
      championName?: string | null;
    } = { ...portada };
    if (coverImageUrl !== undefined) competitionWire.coverImageUrl = coverImageUrl;
    if (includes.has("progress")) competitionWire.progress = progress ?? null;
    if (includes.has("champion")) competitionWire.championName = championName ?? null;
    return publicJsonResponse(
      getPublicCompetitionResponseSchema.parse({ competition: competitionWire }),
    );
  });

  router.openapi(getPublicCoverRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await publicPortal.getCover.execute({ key: keyOf(params) });
    if (!result.isOk()) return failureToHttp(result.error);
    const { competition, standings, calendar, rankings } = result.value;
    const { coverImage, ...portada } = competition;
    const tables = standings.tables.map((table) => ({
      ...table,
      rows: table.rows.map((row) => standingRowToWire(row, TEAM_PAGE_ROW_FIELDS)),
    }));
    const rankingToWire = (ranking: typeof rankings.scorer) => ({
      kind: ranking.kind,
      rows: ranking.rows,
      updatedAt: ranking.updatedAt ? ranking.updatedAt.toISOString() : null,
    });
    return publicJsonResponse(
      getPublicCoverResponseSchema.parse({
        competition: {
          ...portada,
          coverImageUrl: mediaUrl(
            publicCompetitionCoverPath(params.organizationSlug, params.competitionKey),
            coverImage,
          ),
        },
        standings: {
          tables,
          rows: tables[0]?.rows ?? [],
          swiss: standings.swiss,
          qualifyingSpots: tables[0]?.qualifyingSpots ?? null,
          updatedAt: standings.updatedAt ? standings.updatedAt.toISOString() : null,
        },
        calendar: {
          timeZone: calendar.timeZone,
          entries: calendar.entries.map((entry) => calendarEntryToWire(entry, true)),
        },
        rankings: {
          scorer: rankingToWire(rankings.scorer),
          assister: rankingToWire(rankings.assister),
          rating: rankingToWire(rankings.rating),
        },
      }),
    );
  });

  router.openapi(getPublicStandingsRoute, async (c) => {
    const result = await publicPortal.getStandings.execute({ key: keyOf(c.req.valid("param")) });
    if (!result.isOk()) return failureToHttp(result.error);
    const includes = publicIncludes(c.req.valid("query").include);
    const rowsToWire = (rows: readonly PublicStandingRow[]) =>
      rows.map((row) => standingRowToWire(row, includes));
    const tables = result.value.tables.map((table) => ({ ...table, rows: rowsToWire(table.rows) }));
    const { swiss, updatedAt } = result.value;
    const { standings } = getPublicStandingsResponseSchema.parse({
      standings: {
        tables,
        // Deprecated mirrors of the first table for clients that predate `tables` (#359).
        rows: tables[0]?.rows ?? [],
        swiss,
        qualifyingSpots: tables[0]?.qualifyingSpots ?? null,
        updatedAt: updatedAt ? updatedAt.toISOString() : null,
      },
    });
    if (includes.has("tables")) return publicJsonResponse({ standings });
    // Older clients validate `standings` strictly, so an unknown `tables` key would fail them.
    const { tables: _requestedOnly, ...withoutTables } = standings;
    return publicJsonResponse({ standings: withoutTables });
  });

  router.openapi(getPublicCalendarRoute, async (c) => {
    const result = await publicPortal.getCalendar.execute({ key: keyOf(c.req.valid("param")) });
    if (!result.isOk()) return failureToHttp(result.error);
    // Older clients validate entries strictly, so `resultOrigin` is sent only when asked for.
    const withOrigin = c.req.valid("query").include === "origin";
    return publicJsonResponse(
      getPublicCalendarResponseSchema.parse({
        calendar: {
          timeZone: result.value.timeZone,
          entries: result.value.entries.map((entry) => calendarEntryToWire(entry, withOrigin)),
        },
      }),
    );
  });

  router.openapi(getPublicTeamsRoute, async (c) => {
    const result = await publicPortal.getTeams.execute({ key: keyOf(c.req.valid("param")) });
    if (!result.isOk()) return failureToHttp(result.error);
    // Older clients validate each team strictly, so `ref` is sent only when asked for.
    const withRefs = publicIncludes(c.req.valid("query").include).has("refs");
    return publicJsonResponse(
      getPublicTeamsResponseSchema.parse({
        teams: result.value.teams.map(({ name, ref }) => ({
          name,
          ref: withRefs ? ref : undefined,
        })),
      }),
    );
  });

  router.openapi(getPublicTeamRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await publicPortal.getTeam.execute({
      key: keyOf(params),
      teamRef: params.teamRef,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    const team = result.value;
    return publicJsonResponse(
      getPublicTeamResponseSchema.parse({
        team: {
          ref: team.ref,
          name: team.name,
          crestUrl: team.crestUrl,
          roster: team.roster.map(({ playerName }) => ({ playerName })),
          results: team.results.map((entry) => calendarEntryToWire(entry, true)),
          standings: team.standings.map(({ stageKind, groupLabel, row }) => ({
            stageKind,
            groupLabel,
            row: standingRowToWire(row, TEAM_PAGE_ROW_FIELDS),
          })),
        },
      }),
    );
  });

  router.openapi(getPublicOrganizationRoute, async (c) => {
    const result = await publicPortal.getOrganization.execute({
      slug: c.req.valid("param").organizationSlug,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    const organization = result.value;
    return publicJsonResponse(
      getPublicOrganizationResponseSchema.parse({
        organization: {
          slug: organization.slug,
          name: organization.name,
          logoUrl: mediaUrl(publicOrganizationLogoPath(organization.slug), organization.logo),
        },
        competitions: organization.competitions.map((competition) => ({
          competitionKey: competition.competitionKey,
          name: competition.name,
          status: competition.status,
          format: competition.format,
          startsOn: competition.startsOn,
          endsOn: competition.endsOn,
          coverPreset: competition.coverPreset,
          coverImageUrl: mediaUrl(
            publicCompetitionCoverPath(organization.slug, competition.competitionKey),
            competition.coverImage,
          ),
        })),
      }),
    );
  });

  router.openapi(getPublicRulesRoute, async (c) => {
    const result = await publicPortal.getRules.execute({ key: keyOf(c.req.valid("param")) });
    if (!result.isOk()) return failureToHttp(result.error);
    return publicJsonResponse(getPublicRulesResponseSchema.parse({ rules: result.value }));
  });

  router.openapi(getPublicBracketRoute, async (c) => {
    const result = await publicPortal.getBracket.execute({ key: keyOf(c.req.valid("param")) });
    if (!result.isOk()) return failureToHttp(result.error);
    return publicJsonResponse(
      getPublicBracketResponseSchema.parse({ bracket: bracketToWire(result.value) }),
    );
  });

  router.openapi(getPublicRankingRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await publicPortal.getRankings.execute({
      key: keyOf(params),
      kind: params.kind,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    const { kind, rows, updatedAt } = result.value;
    return publicJsonResponse(
      getPublicRankingResponseSchema.parse({
        ranking: { kind, rows, updatedAt: updatedAt ? updatedAt.toISOString() : null },
      }),
    );
  });

  app.route("/", router);

  // Service-only: the storage key holds the organization id, so only the web Worker sees it.
  const internal = createBffOpenApiRouter(deps);
  internal.openapi(resolvePublicOrganizationLogoRoute, async (c) => {
    const result = await publicPortal.resolveMedia.organizationLogo({
      slug: c.req.valid("param").organizationSlug,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(resolvePublicMediaResponseSchema.parse(result.value));
  });
  internal.openapi(resolvePublicCompetitionCoverRoute, async (c) => {
    const result = await publicPortal.resolveMedia.competitionCover({
      key: keyOf(c.req.valid("param")),
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(resolvePublicMediaResponseSchema.parse(result.value));
  });
  app.route("/", internal);
}

/**
 * Opt-in row fields are left undefined when not asked for, which drops them from the JSON:
 * older clients validate rows strictly and keep the shape they know.
 */
function standingRowToWire(row: PublicStandingRow, includes: ReadonlySet<string>) {
  const { teamRef, pointsDeducted, ...shared } = row;
  return {
    ...shared,
    pointsDeducted: includes.has("deductions") ? pointsDeducted : undefined,
    teamRef: includes.has("team_refs") ? teamRef : undefined,
  };
}

function calendarEntryToWire(entry: PublicCalendarEntry, withOrigin: boolean) {
  return {
    roundNumber: entry.roundNumber,
    scheduledStartAt: entry.scheduledStartAt.toISOString(),
    homeTeamName: entry.homeTeamName,
    awayTeamName: entry.awayTeamName,
    status: entry.status,
    score: entry.score,
    // Undefined is dropped from the JSON: clients that did not ask keep the old shape.
    resultOrigin: withOrigin ? entry.resultOrigin : undefined,
  };
}

function bracketToWire(bracket: PublicBracket | null) {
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
