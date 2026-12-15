import { describe, expect, it } from "vite-plus/test";
import { createFutrobClient, FutrobApiError } from "@futrob/sdk";
import { handleGetCompetitionTeamStatisticsRequest } from "./-team-statistics.handler.ts";

/** A real SDK client over a product API that answers `body`: the SDK's contract parse is the guard. */
function sdkAnswering(body: unknown) {
  return createFutrobClient({
    baseUrl: "https://api.futrob.test/api/v1",
    fetchImpl: async () => Response.json(body),
  });
}

describe("competition team statistics BFF", () => {
  it("keeps the product API refusal instead of turning it into an empty list", async () => {
    const result = await handleGetCompetitionTeamStatisticsRequest(
      { organizationId: "org-1", competitionId: "competition-1" },
      {
        load: async () => {
          throw new FutrobApiError({
            status: 403,
            body: {
              code: "statistics.read_forbidden",
              messageKey: "errors.statistics.read_forbidden",
            },
          });
        },
      },
    );

    expect(result.status).toBe(403);
    expect(await result.json()).toMatchObject({ code: "statistics.read_forbidden" });
  });

  it("answers 500 when the SDK rejects malformed product API data", async () => {
    const client = sdkAnswering({ teams: [{ teamId: "team-1" }] });
    const result = await handleGetCompetitionTeamStatisticsRequest(
      { organizationId: "org-1", competitionId: "competition-1" },
      { load: (scope) => client.statistics.getCompetitionTeamStatistics(scope) },
    );

    expect(result.status).toBe(500);
  });
});
