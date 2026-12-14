import {
  Outlet,
  createFileRoute,
  defaultStringifySearch,
  notFound,
  useLocation,
  useMatches,
  useRouter,
} from "@tanstack/react-router";
import {
  parsePortalRef,
  portalPath,
  portalTeamPath,
} from "@/modules/public-portal/presentation/public-portal-model.ts";
import {
  portalHead,
  portalSectionAt,
} from "@/modules/public-portal/presentation/public-portal-meta.ts";
import { publicBracketMatchesTeam } from "@/modules/public-portal/presentation/public-portal-bracket-model.ts";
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
  head: ({ loaderData, match, matches }) => {
    const t = createTranslator(rootLocaleFromMatches(matches));
    // A section can return 404 after the competition summary has already loaded.
    if (!loaderData || match.status === "notFound") {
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
  const { championName, competition, origin, progress, ref } = Route.useLoaderData();
  const { pathname } = useLocation();
  const section = portalSectionAt(ref, pathname);
  // Missing progress alone doesn't tell us whether the calendar is empty.
  const coverWithoutFixtures = useMatches({
    select: (matches) => {
      const page = matches.at(-1);
      if (page?.routeId !== "/$organizationSlug/$competitionKey/" || page.status !== "success")
        return false;
      const cover = page.loaderData?.cover;
      return cover?.calendar.entries.length === 0 && cover.competition.status !== "finished";
    },
  });
  // Share the loaded public resource and only the filters a new visitor can reproduce.
  const sharePath = useMatches({
    select: (matches) => {
      const page = matches.at(-1);
      if (page?.status !== "success") return null;
      if (page.routeId === "/$organizationSlug/$competitionKey/teams_/$teamRef") {
        return page.loaderData ? portalTeamPath(ref, page.loaderData.team.ref) : null;
      }
      if (!section) return null;
      const path = portalPath(ref, section);
      if (page.routeId === "/$organizationSlug/$competitionKey/calendar") {
        const read = page.loaderData?.calendar;
        if (read?.status !== "ready") return null;
        const { team } = page.search;
        return team &&
          read.data.calendar.entries.some(
            (entry) => entry.homeTeamName === team || entry.awayTeamName === team,
          )
          ? path + defaultStringifySearch({ team })
          : path;
      }
      if (page.routeId === "/$organizationSlug/$competitionKey/bracket") {
        const { team, view } = page.search;
        const bracket = page.loaderData?.bracket;
        if (!bracket) return path;
        const assigned =
          team &&
          bracket.stages.some((stage) =>
            stage.rounds.some((round) =>
              round.encounters.some((match) => publicBracketMatchesTeam(match, team)),
            ),
          );
        return path + defaultStringifySearch({ team: assigned ? team : undefined, view });
      }
      if (page.routeId === "/$organizationSlug/$competitionKey/rankings") {
        const { kind, team } = page.search;
        const listed = team && page.loaderData?.ranking.rows.some((row) => row.teamName === team);
        return path + defaultStringifySearch({ kind, team: listed ? team : undefined });
      }
      if (page.routeId === "/$organizationSlug/$competitionKey/" && page.loaderData?.failed)
        return null;
      return path;
    },
  });
  return (
    <PublicPortalLayout
      championName={championName}
      coverWithoutFixtures={coverWithoutFixtures}
      competition={competition}
      origin={origin}
      portalRef={ref}
      progress={progress}
      section={section}
      sharePath={sharePath}
    >
      <Outlet />
    </PublicPortalLayout>
  );
}

function PortalLayoutError() {
  const router = useRouter();
  return <PortalError onRetry={() => void router.invalidate()} />;
}
