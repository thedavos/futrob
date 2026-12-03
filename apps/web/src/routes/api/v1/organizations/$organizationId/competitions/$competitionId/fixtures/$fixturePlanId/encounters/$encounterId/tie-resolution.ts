import { createFileRoute } from "@tanstack/react-router";
import { createAuthenticatedProductApiClient } from "@/context/create-authenticated-product-api-client.ts";
import { handleResolveFixtureTie } from "@/modules/scheduling/server/competition-fixture.handler.ts";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/competitions/$competitionId/fixtures/$fixturePlanId/encounters/$encounterId/tie-resolution",
)({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handleResolveFixtureTie(request, params, (incoming) =>
          createAuthenticatedProductApiClient(incoming),
        ),
    },
  },
});
