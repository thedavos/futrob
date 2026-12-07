import { createFileRoute } from "@tanstack/react-router";
import {
  PortalOrganizationLoading,
  PortalOrganizationNotFound,
  PortalOrganizationView,
} from "@/modules/public-portal/presentation/public-portal-organization.tsx";
import {
  loadPortalOrganization,
  organizationSlugParam,
  PortalOrganizationRouteError,
  portalOrganizationRouteHead,
} from "@/modules/public-portal/presentation/public-portal-organization-route.tsx";

/**
 * Public page of an organization (#368): `/{organizationSlug}`, server-rendered without a session.
 * Static top-level routes (`/pricing`, `/login`, …) still win, and reserved slugs keep them free;
 * a slug stored before its page was reserved is served at `/o/{slug}` instead.
 */
export const Route = createFileRoute("/$organizationSlug/")({
  staleTime: 30_000,
  loader: ({ params }) => loadPortalOrganization(organizationSlugParam(params.organizationSlug)),
  head: ({ loaderData, matches }) => portalOrganizationRouteHead({ loaderData, matches }),
  component: OrganizationRoute,
  pendingComponent: PortalOrganizationLoading,
  notFoundComponent: PortalOrganizationNotFound,
  errorComponent: PortalOrganizationRouteError,
});

function OrganizationRoute() {
  const { competitions, organization } = Route.useLoaderData();
  return <PortalOrganizationView competitions={competitions} organization={organization} />;
}
