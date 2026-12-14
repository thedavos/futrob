import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { PortalCalendarView } from "@/modules/public-portal/presentation/public-portal-calendar.tsx";
import { portalCalendarSearchSchema } from "@/modules/public-portal/presentation/public-portal-model.ts";
import {
  PortalSectionRead,
  sectionRead,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalCalendarLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import { getPublicPortalCalendar } from "@/modules/public-portal/server/public-portal.functions.ts";

const portal = getRouteApi("/$organizationSlug/$competitionKey");

export const Route = createFileRoute("/$organizationSlug/$competitionKey/calendar")({
  preload: false,
  validateSearch: portalCalendarSearchSchema,
  loader: async ({ params }) => ({
    calendar: sectionRead(await getPublicPortalCalendar({ data: params })),
  }),
  pendingComponent: PortalCalendarLoading,
  component: PortalCalendarRoute,
});

function PortalCalendarRoute() {
  const { calendar: read } = Route.useLoaderData();
  const { team } = Route.useSearch();
  const portalRef = Route.useParams();
  const navigate = Route.useNavigate();
  const { competition } = portal.useLoaderData();
  return (
    <PortalSectionRead read={read}>
      {({ calendar }) => (
        <PortalCalendarView
          approvedTeamCount={competition.approvedTeamCount}
          calendar={calendar}
          portalRef={portalRef}
          team={team}
          status={competition.status}
          onTeamChange={(next) => {
            void navigate({
              search: next ? { team: next } : {},
              replace: true,
              resetScroll: false,
            });
          }}
        />
      )}
    </PortalSectionRead>
  );
}
