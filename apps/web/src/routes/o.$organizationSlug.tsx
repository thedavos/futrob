import { createFileRoute, redirect } from "@tanstack/react-router";
import { shadowedBySitePage } from "@/modules/public-portal/presentation/public-portal-model.ts";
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
 * Public page of an organization whose slug was stored before a site page took `/{slug}`
 * (`/o/terms`). Any other slug redirects to its own `/{slug}` page, so each organization has one
 * address.
 */
export const Route = createFileRoute("/o/$organizationSlug")({
  staleTime: 30_000,
  loader: ({ params }) => {
    const slug = organizationSlugParam(params.organizationSlug);
    if (!shadowedBySitePage(slug)) {
      throw redirect({
        to: "/$organizationSlug",
        params: { organizationSlug: slug },
        statusCode: 301,
      });
    }
    return loadPortalOrganization(slug);
  },
  head: ({ loaderData, matches }) => portalOrganizationRouteHead({ loaderData, matches }),
  component: ShadowedOrganizationRoute,
  pendingComponent: PortalOrganizationLoading,
  notFoundComponent: PortalOrganizationNotFound,
  errorComponent: PortalOrganizationRouteError,
});

function ShadowedOrganizationRoute() {
  const { competitions, organization } = Route.useLoaderData();
  return <PortalOrganizationView competitions={competitions} organization={organization} />;
}
