import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { PortalCalendarView } from "@/modules/public-portal/presentation/public-portal-calendar.tsx";
import { absoluteUrl } from "@/shared/infrastructure/seo/page-head.ts";
import {
  portalCalendarSearchSchema,
  portalPath,
} from "@/modules/public-portal/presentation/public-portal-model.ts";
import {
  PortalSectionRead,
  sectionRead,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import {
  getPublicPortalCalendar,
  getPublicPortalFixture,
  getPublicPortalResult,
} from "@/modules/public-portal/server/public-portal.functions.ts";
import { PortalCalendarLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";

const portal = getRouteApi("/$organizationSlug/$competitionKey");

export const Route = createFileRoute("/$organizationSlug/$competitionKey/calendar")({
  preload: false,
  staleTime: 0,
  gcTime: 0,
  headers: () => ({ "Cache-Control": "no-store" }),
  validateSearch: portalCalendarSearchSchema,
  loader: async ({ params }) => ({
    calendar: sectionRead(await getPublicPortalCalendar({ data: params })),
  }),
  pendingComponent: PortalCalendarLoading,
  component: PortalCalendarRoute,
});

function PortalCalendarRoute() {
  const { competition, origin, ref: portalRef } = portal.useLoaderData();
  const { calendar: read } = Route.useLoaderData();
  const { team } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <PortalSectionRead read={read}>
      {({ calendar }) => (
        <PortalCalendarView
          sharing={{
            portalRef,
            round: {
              competitionName: competition.name,
              calendarUrl: absoluteUrl(origin, portalPath(portalRef, "calendar")),
              readCalendar: (signal, roundRef) =>
                getPublicPortalCalendar({ data: { ...portalRef, roundRef }, signal }),
            },
            readFixture: (fixtureRef, signal) =>
              getPublicPortalFixture({ data: { ...portalRef, fixtureRef }, signal }),
            readResult: (resultRef, signal) =>
              getPublicPortalResult({ data: { ...portalRef, resultRef }, signal }),
          }}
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
