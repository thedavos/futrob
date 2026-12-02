import { createFileRoute } from "@tanstack/react-router";
import {
  competitionLifecycleResponseSchema,
  finishCompetitionRequestSchema,
} from "@futrob/api-contracts";
import { handleAuthenticatedBffWithBody } from "@/context/bff-route-handler.ts";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/competitions/$competitionId/finish",
)({
  server: {
    handlers: {
      // A malformed body answers 400 instead of finishing without the reason it carried.
      POST: ({ request, params }) =>
        handleAuthenticatedBffWithBody(request, {
          bodySchema: finishCompetitionRequestSchema,
          responseSchema: competitionLifecycleResponseSchema,
          execute: ({ client }, body) =>
            client.competitions.finish(params.organizationId, params.competitionId, body),
        }),
    },
  },
});
