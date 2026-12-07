import { createFileRoute } from "@tanstack/react-router";
import { createAuthenticatedProductApiClient } from "@/context/create-authenticated-product-api-client.ts";
import { handlePreviewCompetitionFixture } from "@/modules/scheduling/server/competition-fixture.handler.ts";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/competitions/$competitionId/fixture/preview",
)({
  server: {
    handlers: {
      POST: ({ request, params }) =>
        handlePreviewCompetitionFixture(request, params, (incoming) =>
          createAuthenticatedProductApiClient(incoming),
        ),
    },
  },
});
