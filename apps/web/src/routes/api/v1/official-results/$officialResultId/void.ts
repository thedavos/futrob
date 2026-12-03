import { createFileRoute } from "@tanstack/react-router";
import { voidOfficialResult } from "@/modules/results/server/official-selection.ts";

export const Route = createFileRoute("/api/v1/official-results/$officialResultId/void")({
  server: { handlers: { POST: ({ request, params }) => voidOfficialResult(request, params) } },
});
