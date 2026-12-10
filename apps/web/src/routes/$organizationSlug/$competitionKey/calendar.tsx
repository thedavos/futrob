import { createFileRoute } from "@tanstack/react-router";
import { PortalCalendarView } from "@/modules/public-portal/presentation/public-portal-calendar.tsx";
import { portalCalendarSearchSchema } from "@/modules/public-portal/presentation/public-portal-model.ts";
import {
  PortalSectionRead,
  sectionRead,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { getPublicPortalCalendar } from "@/modules/public-portal/server/public-portal.functions.ts";

export const Route = createFileRoute("/$organizationSlug/$competitionKey/calendar")({
  preload: false,
  validateSearch: portalCalendarSearchSchema,
  loader: async ({ params }) => ({
    calendar: sectionRead(await getPublicPortalCalendar({ data: params })),
  }),
  component: PortalCalendarRoute,
});

function PortalCalendarRoute() {
  const { calendar: read } = Route.useLoaderData();
  const { team } = Route.useSearch();
  return (
    <PortalSectionRead read={read}>
      {({ calendar }) => <PortalCalendarView calendar={calendar} initialTeam={team ?? null} />}
    </PortalSectionRead>
  );
}
