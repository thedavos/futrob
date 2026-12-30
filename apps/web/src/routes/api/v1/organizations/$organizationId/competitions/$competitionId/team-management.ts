import { createFileRoute } from "@tanstack/react-router";
import { handleListCompetitionTeamManagementBff } from "../-competition-draft.handler.ts";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/competitions/$competitionId/team-management",
)({
  server: {
    handlers: {
      GET: ({ request, params }) => handleListCompetitionTeamManagementBff(request, params),
    },
  },
});
