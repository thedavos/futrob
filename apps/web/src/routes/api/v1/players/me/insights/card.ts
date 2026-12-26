import { createFileRoute } from "@tanstack/react-router";
import { handleGetMyPlayerCard } from "../-insights.handler.ts";

export const Route = createFileRoute("/api/v1/players/me/insights/card")({
  server: { handlers: { GET: ({ request }) => handleGetMyPlayerCard(request) } },
});
