import { notFound, useRouter } from "@tanstack/react-router";
import { publicOrganizationSlugSchema } from "@futrob/api-contracts";
import { getPublicPortalOrganization } from "@/modules/public-portal/server/public-portal.functions.ts";
import { NOINDEX_META } from "@/shared/infrastructure/seo/crawl-policy.ts";
import { getSiteOrigin } from "@/shared/infrastructure/seo/site-origin.ts";
import { rootLocaleFromMatches } from "@/shared/presentation/i18n/localized-head.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { portalOrganizationHead } from "./public-portal-meta.ts";
import { PortalOrganizationError } from "./public-portal-organization.tsx";
import { PORTAL_UNAVAILABLE } from "./public-portal-route.tsx";

/** The slug of an organization page URL, or a 404 when it cannot be one. */
export function organizationSlugParam(raw: string): string {
  const slug = publicOrganizationSlugSchema.safeParse(raw);
  if (!slug.success) throw notFound();
  return slug.data;
}

/** Loader of an organization page: 404 for an organization without a public competition. */
export async function loadPortalOrganization(slug: string) {
  const read = await getPublicPortalOrganization({ data: { organizationSlug: slug } });
  if (read.status === "not_found") throw notFound();
  if (read.status === "error") throw new Error(PORTAL_UNAVAILABLE);
  return { ...read.data, origin: getSiteOrigin() };
}

/** `<head>` of an organization page; the canonical URL is the page's own address. */
export function portalOrganizationRouteHead({
  loaderData,
  matches,
}: {
  readonly loaderData: Awaited<ReturnType<typeof loadPortalOrganization>> | undefined;
  readonly matches: readonly { readonly loaderData?: unknown }[];
}) {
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
}

/** `errorComponent` of an organization page: retrying reruns its loader. */
export function PortalOrganizationRouteError() {
  const router = useRouter();
  return <PortalOrganizationError onRetry={() => void router.invalidate()} />;
}
