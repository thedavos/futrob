import { Outlet, createFileRoute, notFound, useLocation, useRouter } from "@tanstack/react-router";
import {
  parsePortalRef,
  portalPath,
} from "@/modules/public-portal/presentation/public-portal-model.ts";
import {
  portalHead,
  portalSectionAt,
} from "@/modules/public-portal/presentation/public-portal-meta.ts";
import { PublicPortalLayout } from "@/modules/public-portal/presentation/public-portal-layout.tsx";
import { PORTAL_UNAVAILABLE } from "@/modules/public-portal/presentation/public-portal-route.tsx";
import { PortalFrameLoading } from "@/modules/public-portal/presentation/public-portal-skeleton.tsx";
import {
  PortalError,
  PortalNotFound,
} from "@/modules/public-portal/presentation/public-portal-states.tsx";
import {
  getPublicPortalCompetition,
  getPublicPortalCover,
} from "@/modules/public-portal/server/public-portal.functions.ts";
import { getSiteOrigin } from "@/shared/infrastructure/seo/site-origin.ts";
import { NOINDEX_META } from "@/shared/infrastructure/seo/crawl-policy.ts";
import { rootLocaleFromMatches } from "@/shared/presentation/i18n/localized-head.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";

/**
 * Public portal of a published competition (ADR-0024): `/{organizationSlug}/{competitionKey}`.
 * Signed-out visitors get it server-rendered; a missing, unpublished or another organization's
 * competition is the same not-found page.
 */
export const Route = createFileRoute("/$organizationSlug/$competitionKey")({
  preload: false,
  loader: async ({ location, params }) => {
    const ref = parsePortalRef(params);
    if (!ref) throw notFound();
    // On a cold load of the cover index route, read `/cover` once and hand it down to
    // the index loader via `parentMatchPromise` instead of calling both `/competition` and `/cover`.
    // A failed cover read (e.g. one ranking) must not take the portal layout down: fall back to
    // the competition summary and let the index render its own error.
    let coverFailed = false;
    if (portalSectionAt(ref, location.pathname) === "cover") {
      const coverRead = await getPublicPortalCover({ data: ref });
      if (coverRead.status === "not_found") throw notFound();
      if (coverRead.status === "ready") {
        const { competition } = coverRead.data;
        return {
          ref,
          competition,
          progress: competition.progress ?? null,
          championName: competition.championName ?? null,
          origin: getSiteOrigin(),
          initialCover: coverRead.data,
          coverFailed,
        };
      }
      coverFailed = true;
    }

    const competitionRead = await getPublicPortalCompetition({ data: ref });
    if (competitionRead.status === "not_found") throw notFound();
    if (competitionRead.status === "error") throw new Error(PORTAL_UNAVAILABLE);

    const { competition } = competitionRead.data;
    return {
      ref,
      competition,
      progress: competition.progress ?? null,
      championName: competition.championName ?? null,
      origin: getSiteOrigin(),
      initialCover: null,
      coverFailed,
    };
  },
  head: ({ loaderData, matches }) => {
    const t = createTranslator(rootLocaleFromMatches(matches));
    if (!loaderData) {
      return { meta: [{ title: `${t("portal.notFound.title")} | Futrob` }, NOINDEX_META] };
    }
    const { competition, origin, ref } = loaderData;
    const pathname = matches[matches.length - 1]?.pathname ?? portalPath(ref);
    const section = portalSectionAt(ref, pathname);
    const head = portalHead({ origin, ref, competition, section, t });
    // A page below a section (a team) sets its own canonical; links are not merged by key.
    return section === null ? { meta: head.meta } : head;
  },
  component: PortalLayoutRoute,
  pendingComponent: PortalFrameLoading,
  notFoundComponent: PortalNotFound,
  errorComponent: PortalLayoutError,
});

function PortalLayoutRoute() {
  const { championName, competition, progress, ref } = Route.useLoaderData();
  const { pathname } = useLocation();
  const section = portalSectionAt(ref, pathname);
  return (
    <PublicPortalLayout
      championName={championName}
      competition={competition}
      portalRef={ref}
      progress={progress}
      section={section}
    >
      <Outlet />
    </PublicPortalLayout>
  );
}

function PortalLayoutError() {
  const router = useRouter();
  return <PortalError onRetry={() => void router.invalidate()} />;
}
