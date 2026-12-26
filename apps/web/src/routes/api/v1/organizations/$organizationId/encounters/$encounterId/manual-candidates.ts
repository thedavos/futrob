import { createFileRoute } from "@tanstack/react-router";
import {
  captureManualCandidates,
  listManualCandidates,
} from "@/modules/results/server/manual-candidates.ts";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/encounters/$encounterId/manual-candidates",
)({
  server: {
    handlers: {
      GET: ({ request, params }) => listManualCandidates(request, params),
      POST: ({ request, params }) => captureManualCandidates(request, params),
    },
  },
});
