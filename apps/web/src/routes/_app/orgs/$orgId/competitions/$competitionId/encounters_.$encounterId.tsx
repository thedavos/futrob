import { createFileRoute } from "@tanstack/react-router";
import { administrativeEntryOf } from "@/modules/results/presentation/administrative-entry.ts";
import {
  encounterDetailSearchSchema,
  encounterListReturn,
} from "@/modules/results/presentation/encounter-list-return.ts";
import { preloadMatchCenter } from "@/modules/results/presentation/match-center-query.ts";
import { EncounterRoute } from "@/modules/results/presentation/encounter-route.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute(
  "/_app/orgs/$orgId/competitions/$competitionId/encounters_/$encounterId",
)({
  validateSearch: encounterDetailSearchSchema,
  preloadStaleTime: 0,
  loader: ({ context, params, preload }) => {
    if (preload) preloadMatchCenter(context.queryClient, params);
  },
  head: localizedHead("encounter.documentTitle"),
  component: EncounterPage,
});

function EncounterPage() {
  const { orgId, competitionId, encounterId } = Route.useParams();
  const search = Route.useSearch();
  return (
    <EncounterRoute
      administrativeEntry={administrativeEntryOf(search)}
      competitionId={competitionId}
      encounterId={encounterId}
      listReturn={encounterListReturn(search)}
      organizationId={orgId}
    />
  );
}
