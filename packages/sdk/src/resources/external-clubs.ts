import {
  connectTeamExternalClubRequestSchema,
  connectTeamExternalClubResponseSchema,
  getTeamExternalClubResponseSchema,
  runExternalClubCrestChecksResponseSchema,
  type ConnectTeamExternalClubRequest,
  type ConnectTeamExternalClubResponse,
  type GetTeamExternalClubResponse,
  type RunExternalClubCrestChecksResponse,
} from "@futrob/api-contracts";
import type { HttpClient, RequestOptions } from "../http.ts";
import { apiPath } from "../internal/path.ts";

/** Competition-scoped EA external-club link for a team. */
export function createTeamExternalClubsResource(http: HttpClient) {
  return {
    async connect(
      organizationId: string,
      competitionId: string,
      teamId: string,
      input: ConnectTeamExternalClubRequest,
      options: RequestOptions = {},
    ): Promise<ConnectTeamExternalClubResponse> {
      const body = connectTeamExternalClubRequestSchema.parse(input);
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "competitions",
          competitionId,
          "teams",
          teamId,
          "external-club",
        ),
        method: "PUT",
        body,
        options,
        parse: (data) => connectTeamExternalClubResponseSchema.parse(data),
      });
    },

    async retrieve(
      organizationId: string,
      competitionId: string,
      teamId: string,
      options: RequestOptions = {},
    ): Promise<GetTeamExternalClubResponse> {
      return http.request({
        path: apiPath(
          "organizations",
          organizationId,
          "competitions",
          competitionId,
          "teams",
          teamId,
          "external-club",
        ),
        method: "GET",
        options,
        parse: (data) => getTeamExternalClubResponseSchema.parse(data),
      });
    },

    /**
     * Service-only (internal secret): stores the EA crest of a batch of connected clubs that
     * still have none, never-checked first (Cron entry point, #399).
     */
    async runCrestChecks(
      options: RequestOptions = {},
    ): Promise<RunExternalClubCrestChecksResponse> {
      return http.request({
        path: "/internal/teams/external-club-crests/run",
        method: "POST",
        options,
        parse: (data) => runExternalClubCrestChecksResponseSchema.parse(data),
      });
    },
  };
}

export type TeamExternalClubsResource = ReturnType<typeof createTeamExternalClubsResource>;
