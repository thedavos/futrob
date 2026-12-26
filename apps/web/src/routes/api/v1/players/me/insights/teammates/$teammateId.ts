import { createFileRoute } from "@tanstack/react-router";
import { handleGetMyTeammateComparison } from "../../-insights.handler.ts";

export const Route = createFileRoute("/api/v1/players/me/insights/teammates/$teammateId")({
  server: {
    handlers: {
      GET: ({ request, params }) => handleGetMyTeammateComparison(request, params),
    },
  },
});
