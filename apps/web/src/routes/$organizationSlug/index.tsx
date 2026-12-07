import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { publicOrganizationSlugSchema } from "@futrob/api-contracts";
import { portalOrganizationHead } from "@/modules/public-portal/presentation/public-portal-meta.ts";
import {
  PortalOrganizationError,
  PortalOrganizationLoading,
  PortalOrganizationNotFound,
  PortalOrganizationView,
} from "@/modules/public-portal/presentation/public-portal-organization.tsx";
import { PORTAL_UNAVAILABLE } from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { getPublicPortalOrganization } from "@/modules/public-portal/server/public-portal.functions.ts";
import { NOINDEX_META } from "@/shared/infrastructure/seo/crawl-policy.ts";
import { getSiteOrigin } from "@/shared/infrastructure/seo/site-origin.ts";
import { rootLocaleFromMatches } from "@/shared/presentation/i18n/localized-head.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";

/**
 * Public page of an organization (#368): `/{organizationSlug}`, server-rendered without a session.
 * Static top-level routes (`/pricing`, `/login`, …) still win, and reserved slugs keep them free.
 */
export const Route = createFileRoute("/$organizationSlug/")({
  staleTime: 30_000,
  loader: async ({ params }) => {
    const slug = publicOrganizationSlugSchema.safeParse(params.organizationSlug);
    if (!slug.success) throw notFound();
    const read = await getPublicPortalOrganization({ data: { organizationSlug: slug.data } });
    if (read.status === "not_found") throw notFound();
    if (read.status === "error") throw new Error(PORTAL_UNAVAILABLE);
    return { ...read.data, origin: getSiteOrigin() };
  },
  head: ({ loaderData, matches }) => {
    const t = createTranslator(rootLocaleFromMatches(matches));
    if (!loaderData) {
      return {
        meta: [{ title: `${t("portal.organization.notFound.title")} | Futrob` }, NOINDEX_META],
      };
    }
    return portalOrganizationHead({
      origin: loaderData.origin,
      organization: loaderData.organization,
      t,
    });
  },
  component: OrganizationRoute,
  pendingComponent: PortalOrganizationLoading,
  notFoundComponent: PortalOrganizationNotFound,
  errorComponent: OrganizationRouteError,
});

function OrganizationRoute() {
  const { competitions, organization } = Route.useLoaderData();
  return <PortalOrganizationView competitions={competitions} organization={organization} />;
}

function OrganizationRouteError() {
  const router = useRouter();
  return <PortalOrganizationError onRetry={() => void router.invalidate()} />;
}
