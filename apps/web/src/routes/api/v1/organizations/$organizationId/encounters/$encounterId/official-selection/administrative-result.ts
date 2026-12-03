import { createFileRoute } from "@tanstack/react-router";
import { recordAdministrativeResult } from "@/modules/results/server/official-selection.ts";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/encounters/$encounterId/official-selection/administrative-result",
)({
  server: {
    handlers: { POST: ({ request, params }) => recordAdministrativeResult(request, params) },
  },
});
