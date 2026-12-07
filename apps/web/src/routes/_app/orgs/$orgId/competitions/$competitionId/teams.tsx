import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/orgs/$orgId/competitions/$competitionId/teams")({
  validateSearch: z.object({ teamId: z.string().min(1).optional() }),
  head: localizedHead("competition.teams.title"),
});
