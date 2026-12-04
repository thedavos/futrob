import { createFileRoute, redirect } from "@tanstack/react-router";

// No players directory yet that respects per-roster access; rosters live under Teams.
export const Route = createFileRoute("/_app/orgs/$orgId/players")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/orgs/$orgId/teams", params, replace: true });
  },
});
