import type { GetMyPlayerInsightsQuery } from "@futrob/api-contracts";
import type { ActorId } from "@futrob/shared-kernel";
import type { PlayerInsightsFlow } from "@/application/analytics/player-insights.flow.ts";
import { failureToHttp } from "@/http/errors.ts";
import {
  toPlayerCardDto,
  toPlayerInsightsDto,
  toTeammateComparisonDto,
} from "@/http/mappers/player-insights.ts";
import type { createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import {
  getMyPlayerCardRoute,
  getMyPlayerInsightsRoute,
  getMyTeammateComparisonRoute,
} from "@/http/openapi/routes/player-insights.ts";
import { gameProfilePeriod } from "@/http/routes/game-profile-period.ts";
import { jsonResponse } from "@/utils/http-response.ts";

/** Player Plus analysis. The flow checks access on every request; nothing here is cached. */
export function registerPlayerInsightsRoutes(
  secured: ReturnType<typeof createServiceOpenApiRouter>,
  flow: PlayerInsightsFlow,
): void {
  secured.openapi(getMyPlayerInsightsRoute, async (c) => {
    const result = await flow.insights(requestFrom(c.get("actorId"), c.req.valid("query")));
    return result.isOk()
      ? jsonResponse(toPlayerInsightsDto(result.value))
      : failureToHttp(result.error);
  });

  secured.openapi(getMyTeammateComparisonRoute, async (c) => {
    const result = await flow.compareTeammate({
      ...requestFrom(c.get("actorId"), c.req.valid("query")),
      teammateId: c.req.valid("param").teammateId,
    });
    return result.isOk()
      ? jsonResponse(toTeammateComparisonDto(result.value))
      : failureToHttp(result.error);
  });

  secured.openapi(getMyPlayerCardRoute, async (c) => {
    const result = await flow.card(requestFrom(c.get("actorId"), c.req.valid("query")));
    return result.isOk()
      ? jsonResponse(toPlayerCardDto(result.value))
      : failureToHttp(result.error);
  });
}

function requestFrom(actorId: ActorId, query: GetMyPlayerInsightsQuery) {
  return { actorId, externalClubId: query.externalClubId, period: gameProfilePeriod(query) };
}
