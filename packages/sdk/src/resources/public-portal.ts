import {
  getPublicBracketResponseSchema,
  getPublicCalendarResponseSchema,
  getPublicResultResponseSchema,
  getPublicFixtureResponseSchema,
  type GetPublicFixtureResponse,
  publicTableRefSchema,
  publicTeamRefSchema,
  publicFixtureRefSchema,
  getPublicResultGraphicQuerySchema,
  getPublicPortraitGraphicQuerySchema,
  type GetPublicPortraitGraphicQuery,
  type GetPublicResultGraphicQuery,
  getPublicCompetitionResponseSchema,
  getPublicCoverResponseSchema,
  getPublicOrganizationResponseSchema,
  getPublicRankingResponseSchema,
  getPublicRulesResponseSchema,
  getPublicStandingsResponseSchema,
  getPublicTeamResponseSchema,
  getPublicTeamsResponseSchema,
  listPublicCompetitionsResponseSchema,
  resolvePublicMediaResponseSchema,
  publicResultRefSchema,
  type GetPublicBracketResponse,
  type GetPublicCalendarResponse,
  type GetPublicResultResponse,
  type GetPublicCompetitionResponse,
  type GetPublicCoverResponse,
  type GetPublicOrganizationResponse,
  type GetPublicRankingResponse,
  type GetPublicRulesResponse,
  type GetPublicStandingsResponse,
  type GetPublicTeamResponse,
  type GetPublicTeamsResponse,
  type ListPublicCompetitionsResponse,
  type ResolvePublicMediaResponse,
  type PublicRankingKindDto,
} from "@futrob/api-contracts";
import type { HttpClient, RequestOptions } from "../http.ts";
import { readResultPng } from "../internal/result-png.ts";
import { apiPath } from "../internal/path.ts";

/** Where a published competition lives publicly: `/{organizationSlug}/{competitionKey}` (ADR-0024). */
export interface PublicCompetitionRef {
  readonly organizationSlug: string;
  readonly competitionKey: string;
}

/**
 * Anonymous reads of a published competition. They need no session, so a client built
 * without `getAccessToken` can call them; a missing, unpublished or other organization's
 * competition is a 404 `FutrobApiError` with code `public_portal.competition_not_found`.
 */
export function createPublicPortalResource(http: HttpClient) {
  const path = (ref: PublicCompetitionRef, ...rest: string[]) =>
    apiPath(
      "public",
      "organizations",
      ref.organizationSlug,
      "competitions",
      ref.competitionKey,
      ...rest,
    );
  function readGraphic(
    target: string,
    query: GetPublicResultGraphicQuery,
    options: RequestOptions,
  ) {
    const { format, locale, v } = query;
    return http.request({
      method: "GET",
      path: `${target}?format=${format}&locale=${locale}&v=${v}`,
      options,
      accept: "image/png",
      readBinary: (response) => readResultPng(response, format),
    });
  }
  return {
    /** Every published, paused or finished competition by public address (sitemap source). */
    async listCompetitions(options: RequestOptions = {}): Promise<ListPublicCompetitionsResponse> {
      return http.request({
        path: apiPath("public", "competitions"),
        method: "GET",
        options,
        parse: (data) => listPublicCompetitionsResponseSchema.parse(data),
      });
    },
    async getCompetition(
      ref: PublicCompetitionRef,
      options: RequestOptions & {
        readonly include?: readonly ("cover" | "progress" | "champion")[];
      } = {},
    ): Promise<GetPublicCompetitionResponse> {
      const { include = ["cover"], ...requestOptions } = options;
      const suffix = include.length > 0 ? `?include=${include.join(",")}` : "";
      return http.request({
        // Opt-in fields (`cover`, `progress`, `champion`); unrequested fields stay omitted.
        path: `${path(ref)}${suffix}`,
        method: "GET",
        options: requestOptions,
        parse: (data) => getPublicCompetitionResponseSchema.parse(data),
      });
    },
    async getCover(
      ref: PublicCompetitionRef,
      options: RequestOptions & { readonly includeGraphics?: boolean } = {},
    ): Promise<GetPublicCoverResponse> {
      const { includeGraphics, ...requestOptions } = options;
      return http.request({
        path: path(ref, "cover") + (includeGraphics ? "?include=graphics" : ""),
        method: "GET",
        options: requestOptions,
        parse: (data) => getPublicCoverResponseSchema.parse(data),
      });
    },
    async getChampionGraphic(
      ref: PublicCompetitionRef,
      championRef: string,
      query: GetPublicPortraitGraphicQuery,
      options: RequestOptions = {},
    ): Promise<Uint8Array<ArrayBuffer>> {
      return readGraphic(
        path(ref, "champions", publicTeamRefSchema.parse(championRef), "graphic"),
        getPublicPortraitGraphicQuerySchema.parse(query),
        options,
      );
    },
    async getStandings(
      ref: PublicCompetitionRef,
      options: RequestOptions & {
        readonly includeGraphics?: boolean;
        readonly includeCrests?: boolean;
      } = {},
    ): Promise<GetPublicStandingsResponse> {
      const { includeGraphics, includeCrests, ...requestOptions } = options;
      return http.request({
        // One table per stage and group (#359), with each row's deduction and team reference
        // (#368); without them the API keeps the older shape.
        path: `${path(ref, "standings")}?include=tables,deductions,team_refs${includeGraphics ? ",graphics" : ""}${includeGraphics && includeCrests ? ",crests" : ""}`,
        method: "GET",
        options: requestOptions,
        parse: (data) => getPublicStandingsResponseSchema.parse(data),
      });
    },
    async getStandingsGraphic(
      ref: PublicCompetitionRef,
      tableRef: string,
      query: GetPublicPortraitGraphicQuery,
      options: RequestOptions = {},
    ): Promise<Uint8Array<ArrayBuffer>> {
      return readGraphic(
        path(ref, "standings", publicTableRefSchema.parse(tableRef), "graphic"),
        getPublicPortraitGraphicQuerySchema.parse(query),
        options,
      );
    },
    async getCalendar(
      ref: PublicCompetitionRef,
      options: RequestOptions & {
        readonly includeShare?: boolean;
        readonly includeGraphics?: boolean;
        readonly includeFixtures?: boolean;
        readonly roundRef?: string;
      } = {},
    ): Promise<GetPublicCalendarResponse> {
      const { includeShare, includeGraphics, includeFixtures, roundRef, ...requestOptions } =
        options;
      const include = includeShare
        ? "origin,share"
        : includeGraphics
          ? "origin,graphics"
          : "origin";
      return http.request({
        path: `${path(ref, "calendar")}?include=${include}${includeFixtures ? ",fixtures" : ""}${roundRef === undefined ? "" : "&roundRef=" + encodeURIComponent(roundRef)}`,
        method: "GET",
        options: requestOptions,
        parse: (data) => getPublicCalendarResponseSchema.parse(data),
      });
    },
    async getResult(
      ref: PublicCompetitionRef,
      resultRef: string,
      options: RequestOptions & { readonly includeSocial?: boolean } = {},
    ): Promise<GetPublicResultResponse> {
      const { includeSocial, ...requestOptions } = options;
      return http.request({
        path:
          path(ref, "results", publicResultRefSchema.parse(resultRef)) +
          (includeSocial ? "?include=social" : ""),
        method: "GET",
        options: requestOptions,
        parse: (data) => getPublicResultResponseSchema.parse(data),
      });
    },
    async getResultGraphic(
      ref: PublicCompetitionRef,
      resultRef: string,
      query: GetPublicResultGraphicQuery,
      options: RequestOptions = {},
    ): Promise<Uint8Array<ArrayBuffer>> {
      return readGraphic(
        path(ref, "results", publicResultRefSchema.parse(resultRef), "graphic"),
        getPublicResultGraphicQuerySchema.parse(query),
        options,
      );
    },
    async getFixture(
      ref: PublicCompetitionRef,
      fixtureRef: string,
      options: RequestOptions = {},
    ): Promise<GetPublicFixtureResponse> {
      return http.request({
        path: path(ref, "fixtures", publicFixtureRefSchema.parse(fixtureRef)),
        method: "GET",
        options,
        parse: (data) => getPublicFixtureResponseSchema.parse(data),
      });
    },
    async getFixtureGraphic(
      ref: PublicCompetitionRef,
      fixtureRef: string,
      query: GetPublicPortraitGraphicQuery,
      options: RequestOptions = {},
    ): Promise<Uint8Array<ArrayBuffer>> {
      return readGraphic(
        path(ref, "fixtures", publicFixtureRefSchema.parse(fixtureRef), "graphic"),
        getPublicPortraitGraphicQuerySchema.parse(query),
        options,
      );
    },
    async getTeams(
      ref: PublicCompetitionRef,
      options: RequestOptions = {},
    ): Promise<GetPublicTeamsResponse> {
      return http.request({
        // Each team's public reference for its page (#368).
        path: `${path(ref, "teams")}?include=refs`,
        method: "GET",
        options,
        parse: (data) => getPublicTeamsResponseSchema.parse(data),
      });
    },
    /** One team's public page by its competition-scoped reference (#368). */
    async getTeam(
      ref: PublicCompetitionRef,
      teamRef: string,
      options: RequestOptions = {},
    ): Promise<GetPublicTeamResponse> {
      return http.request({
        path: path(ref, "teams", teamRef),
        method: "GET",
        options,
        parse: (data) => getPublicTeamResponseSchema.parse(data),
      });
    },
    /**
     * An organization's public page: its name, logo and listed competitions (#368). An unknown
     * organization, or one with nothing published, is a 404 `public_portal.organization_not_found`.
     */
    async getOrganization(
      organizationSlug: string,
      options: RequestOptions = {},
    ): Promise<GetPublicOrganizationResponse> {
      return http.request({
        path: apiPath("public", "organizations", organizationSlug),
        method: "GET",
        options,
        parse: (data) => getPublicOrganizationResponseSchema.parse(data),
      });
    },
    async getRules(
      ref: PublicCompetitionRef,
      options: RequestOptions = {},
    ): Promise<GetPublicRulesResponse> {
      return http.request({
        path: path(ref, "rules"),
        method: "GET",
        options,
        parse: (data) => getPublicRulesResponseSchema.parse(data),
      });
    },
    async getBracket(
      ref: PublicCompetitionRef,
      options: RequestOptions = {},
    ): Promise<GetPublicBracketResponse> {
      return http.request({
        path: path(ref, "bracket"),
        method: "GET",
        options,
        parse: (data) => getPublicBracketResponseSchema.parse(data),
      });
    },
    async getRanking(
      ref: PublicCompetitionRef,
      kind: PublicRankingKindDto,
      options: RequestOptions = {},
    ): Promise<GetPublicRankingResponse> {
      return http.request({
        path: path(ref, "rankings", kind),
        method: "GET",
        options,
        parse: (data) => getPublicRankingResponseSchema.parse(data),
      });
    },
  };
}

export type PublicPortalResource = ReturnType<typeof createPublicPortalResource>;

/**
 * Service-only (#368): the R2 key behind a public image, for the web's public media route. The
 * key holds the organization id, so it must never reach a browser. 404 when the image is not an
 * upload or its organization or competition is not public.
 */
export function createPublicMediaResource(http: HttpClient) {
  const organization = (organizationSlug: string, ...rest: string[]) =>
    apiPath("internal", "public-media", "organizations", organizationSlug, ...rest);
  return {
    async resolveOrganizationLogo(
      organizationSlug: string,
      options: RequestOptions = {},
    ): Promise<ResolvePublicMediaResponse> {
      return http.request({
        path: organization(organizationSlug, "logo"),
        method: "GET",
        options,
        parse: (data) => resolvePublicMediaResponseSchema.parse(data),
      });
    },
    async resolveCompetitionCover(
      ref: PublicCompetitionRef,
      options: RequestOptions = {},
    ): Promise<ResolvePublicMediaResponse> {
      return http.request({
        path: organization(ref.organizationSlug, "competitions", ref.competitionKey, "cover"),
        method: "GET",
        options,
        parse: (data) => resolvePublicMediaResponseSchema.parse(data),
      });
    },
  };
}

export type PublicMediaResource = ReturnType<typeof createPublicMediaResource>;
