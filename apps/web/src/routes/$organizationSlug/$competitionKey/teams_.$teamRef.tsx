import { createFileRoute, getRouteApi, notFound } from "@tanstack/react-router";
import { publicTeamRefSchema } from "@futrob/api-contracts";
import { parsePortalRef } from "@/modules/public-portal/presentation/public-portal-model.ts";
import { portalTeamHead } from "@/modules/public-portal/presentation/public-portal-meta.ts";
import {
  PORTAL_UNAVAILABLE,
  PortalSectionError,
} from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalTeamLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import {
  PortalTeamNotFound,
  PortalTeamView,
} from "@/modules/public-portal/presentation/public-portal-team.tsx";
import { getPublicPortalTeam } from "@/modules/public-portal/server/public-portal.functions.ts";
import type { Route as PortalLayoutRoute } from "../$competitionKey.tsx";
import { NOINDEX_META } from "@/shared/infrastructure/seo/crawl-policy.ts";
import { rootLocaleFromMatches } from "@/shared/presentation/i18n/localized-head.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";

const PORTAL_ROUTE_ID = "/$organizationSlug/$competitionKey";

type PortalLoaderData = (typeof PortalLayoutRoute)["types"]["loaderData"];

/** `head` only types this route's own match; the portal layout above it holds the competition. */
function portalLoaderData(
  matches: readonly { readonly routeId: string; readonly loaderData?: unknown }[],
): PortalLoaderData | undefined {
  const match = matches.find((candidate) => candidate.routeId === PORTAL_ROUTE_ID);
  // SAFETY: the match with this route id is the portal layout above every team page, so its
  // loader data has the layout loader's return type.
  return match?.loaderData as PortalLoaderData | undefined;
}

/**
 * A team's public page (#368) inside the portal frame. Not nested under the Teams tab, so that
 * tab's search and cards do not render above it.
 */
export const Route = createFileRoute("/$organizationSlug/$competitionKey/teams_/$teamRef")({
  staleTime: 30_000,
  loader: async ({ params }) => {
    const ref = parsePortalRef(params);
    const teamRef = publicTeamRefSchema.safeParse(params.teamRef);
    if (!ref || !teamRef.success) throw notFound();
    const read = await getPublicPortalTeam({ data: { ...ref, teamRef: teamRef.data } });
    if (read.status === "not_found") throw notFound();
    if (read.status === "error") throw new Error(PORTAL_UNAVAILABLE);
    return read.data;
  },
  head: ({ loaderData, matches, params }) => {
    const t = createTranslator(rootLocaleFromMatches(matches));
    const portal = portalLoaderData(matches);
    if (!loaderData || !portal) {
      return { meta: [{ title: `${t("portal.team.notFound.title")} | Futrob` }, NOINDEX_META] };
    }
    return portalTeamHead({
      origin: portal.origin,
      ref: portal.ref,
      teamRef: params.teamRef,
      teamName: loaderData.team.name,
      competition: portal.competition,
      t,
    });
  },
  component: PortalTeamRoute,
  pendingComponent: PortalTeamLoading,
  notFoundComponent: PortalTeamRouteNotFound,
  errorComponent: PortalSectionError,
});

const portalRoute = getRouteApi(PORTAL_ROUTE_ID);

function PortalTeamRoute() {
  const { team } = Route.useLoaderData();
  const { competition, ref } = portalRoute.useLoaderData();
  return <PortalTeamView portalRef={ref} team={team} timeZone={competition.timeZone} />;
}

function PortalTeamRouteNotFound() {
  const { competitionKey, organizationSlug } = Route.useParams();
  return <PortalTeamNotFound portalRef={{ competitionKey, organizationSlug }} />;
}
