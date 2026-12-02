import { createFileRoute, redirect } from "@tanstack/react-router";

// Premium competition analytics (`FTR-ANA-001`) are deferred to v1.1; redirect direct visits.
export const Route = createFileRoute("/_app/orgs/$orgId/competitions/$competitionId/analytics")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/orgs/$orgId/competitions/$competitionId",
      params,
      replace: true,
    });
  },
});
