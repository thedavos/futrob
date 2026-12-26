import { createFileRoute } from "@tanstack/react-router";
import { handleGetMyPlayerInsights } from "./-insights.handler.ts";

export const Route = createFileRoute("/api/v1/players/me/insights")({
  server: { handlers: { GET: ({ request }) => handleGetMyPlayerInsights(request) } },
});
