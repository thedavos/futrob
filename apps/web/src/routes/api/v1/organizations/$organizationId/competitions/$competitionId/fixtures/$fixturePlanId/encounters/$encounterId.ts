import { createFileRoute } from "@tanstack/react-router";
import { createAuthenticatedProductApiClient } from "@/context/create-authenticated-product-api-client.ts";
import { handleEditFixtureEncounter } from "@/modules/scheduling/server/competition-fixture.handler.ts";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/competitions/$competitionId/fixtures/$fixturePlanId/encounters/$encounterId",
)({
  server: {
    handlers: {
      PATCH: ({ request, params }) =>
        handleEditFixtureEncounter(request, params, (incoming) =>
          createAuthenticatedProductApiClient(incoming),
        ),
    },
  },
});
