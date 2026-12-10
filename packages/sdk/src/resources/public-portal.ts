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
  resolvePublicMediaResponseSchema,
  type GetPublicBracketResponse,
  type GetPublicCalendarResponse,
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
      options: RequestOptions = {},
    ): Promise<GetPublicCoverResponse> {
      return http.request({
        path: path(ref, "cover"),
        method: "GET",
        options,
        parse: (data) => getPublicCoverResponseSchema.parse(data),
      });
    },
    async getStandings(
      ref: PublicCompetitionRef,
      options: RequestOptions = {},
    ): Promise<GetPublicStandingsResponse> {
      return http.request({
        // One table per stage and group (#359), with each row's deduction and team reference
        // (#368); without them the API keeps the older shape.
        path: `${path(ref, "standings")}?include=tables,deductions,team_refs`,
        method: "GET",
        options,
        parse: (data) => getPublicStandingsResponseSchema.parse(data),
      });
    },
    async getCalendar(
      ref: PublicCompetitionRef,
      options: RequestOptions = {},
    ): Promise<GetPublicCalendarResponse> {
      return http.request({
        // Says which official results an organizer recorded administratively (#356); an API
        // that predates it ignores the query and entries read without `resultOrigin`.
        path: `${path(ref, "calendar")}?include=origin`,
        method: "GET",
        options,
        parse: (data) => getPublicCalendarResponseSchema.parse(data),
      });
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
