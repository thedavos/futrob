import { slugifyOrganizationText } from "@futrob/organizations";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRouter,
  createRootRoute,
  createRoute,
  createMemoryHistory,
  RouterProvider,
  useLocation,
} from "@tanstack/react-router";
import { applyStyles, useExternalSync } from "@futrob/ui";
import {
  configureCompetitionsStory,
  resetCompetitionsStoryRequests,
} from "@/modules/competitions/presentation/competitions-story-client.ts";
import { configureEntryInvitationsStory } from "@/modules/competitions/presentation/entry-invitations-story-client.ts";
import {
  exploreCompetitionFixture,
  explorePageFixture,
  seedExploreAccess,
} from "@/modules/competitions/presentation/explore/explore-competitions.fixtures.ts";
import {
  configureOrganizationsStory,
  STORY_ORGANIZATION_PROFILE,
} from "@/modules/organizations/presentation/organizations-story-client.ts";
import { configurePlayerStory } from "@/modules/teams/presentation/player-story-client.ts";
import {
  playerRosterInvitationsFixture,
  playerExternalClubFixture,
  playerGameAccountFixture,
  playerProfileFixture,
} from "@/modules/teams/presentation/player-story-fixtures.ts";
import {
  configurePlayerMatchesStory,
  configurePlayerStatisticsStory,
  configurePlayerInsightsStory,
} from "@/modules/statistics/presentation/player-matches-story-client.ts";
import { queryKeys } from "../query/query-keys.ts";
import {
  PENDING_ACTIVITY_LIMIT,
  RECENT_ACTIVITY_LIMIT,
} from "@/modules/notifications/presentation/activity-sources.ts";
import { gameProfileReadyFixture } from "@/modules/statistics/presentation/player-profile/player-statistics-page.fixtures.ts";
import {
  cardResponseFixture,
  insightsFixture,
  teammateComparisonFixture,
} from "@/modules/statistics/presentation/player-insights/player-insights.fixtures.ts";
import { PlanAdminRoute } from "@/modules/billing/presentation/plan-admin-page.tsx";
import { DisputeCenter } from "@/modules/billing/presentation/dispute-center.tsx";
import { ProviderHealthPage } from "@/modules/game-data/presentation/provider-health-page.tsx";
import { setProviderHealthStoryScenario } from "@/modules/game-data/presentation/provider-health-story-client.ts";
import { AdminAccessDenied } from "../admin/superuser-gate.tsx";
import { I18nProvider } from "../i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "../live-status-region.tsx";
import {
  FlowContext,
  seedLeague,
  setup,
  useFlow,
  type Profile,
  type Seed,
  type Session,
} from "./session.tsx";
import { createFlowApi } from "./flow-api.ts";
import { Toolbar, Panel, Menu, styles } from "./controls.tsx";
import { Player, localMatches } from "./player.tsx";
import { Organizer, Teams } from "./organizer.tsx";
import { Captain } from "./captain.tsx";
import { Match } from "./match.tsx";
import { Landing } from "./landing.tsx";
import { Portal } from "./portal.tsx";
import { Onboarding, Auth, Account } from "./identity.tsx";
import "@/styles.css";

function Admin({ path }: { path: string }) {
  const { league: l, profile } = useFlow();
  if (l.denied || profile !== "Admin") return <AdminAccessDenied />;
  if (path === "/admin/billing") return <PlanAdminRoute />;
  if (path === "/admin/billing/disputes") return <DisputeCenter />;
  if (path === "/admin/provider-health") return <ProviderHealthPage />;
  return (
    <Panel title="Administración" kicker="Superusuario">
      <Menu
        items={[
          ["Planes y solicitudes", "/admin/billing"],
          ["Disputas de facturación", "/admin/billing/disputes"],
          ["Estado del proveedor", "/admin/provider-health"],
        ]}
      />
    </Panel>
  );
}
function Screen({ path }: { path: string }) {
  if (path.startsWith("/onboarding")) return <Onboarding path={path} />;
  if (path.startsWith("/liga-norte")) return <Portal path={path} />;
  if (["/", "/terms", "/privacy", "/refunds", "/pricing"].includes(path))
    return <Landing path={path} />;
  if (
    path.startsWith("/account") ||
    path === "/restore" ||
    path === "/email/unsubscribe" ||
    path === "/player/profile"
  )
    return <Account path={path} />;
  return (
    <div {...applyStyles(styles.frame)}>
      {["/signup", "/login", "/forgot-password", "/reset-password"].includes(path) ? (
        <Auth path={path} />
      ) : path.startsWith("/admin") ? (
        <Admin path={path} />
      ) : path.startsWith("/captain") ? (
        <Captain path={path} />
      ) : path === "/teams" ? (
        <Teams />
      ) : ["/match", "/preview", "/reschedule"].includes(path) ||
        path.includes("/encounters/") ||
        path.endsWith("/encounters") ? (
        <Match path={path} />
      ) : path.startsWith("/orgs") ||
        [setup, "/entries", "/schedule", "/lifecycle", "/sanctions"].includes(path) ? (
        <Organizer path={path} />
      ) : (
        <Player path={path} />
      )}
    </div>
  );
}
function Shell() {
  const location = useLocation();
  const { league, go } = useFlow();
  const pathname = location.pathname.replace(/\/$/, "") || "/";
  const slug = "/" + slugifyOrganizationText(league.organization);
  const path =
    (pathname === slug && slug !== "/") || pathname.startsWith(slug + "/cmp_apertura")
      ? "/liga-norte" + pathname.slice(slug.length)
      : pathname;
  useExternalSync(() => {
    if (location.hash) document.getElementById(location.hash)?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [path, location.hash]);
  return (
    <div
      {...applyStyles(styles.canvas)}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
        if (
          !(link instanceof HTMLAnchorElement) ||
          link.target ||
          link.hasAttribute("download") ||
          link.origin !== window.location.origin ||
          !link.getAttribute("href")?.startsWith("/")
        )
          return;
        event.preventDefault();
        go(link.pathname + link.search + link.hash);
      }}
    >
      <Toolbar />
      <LiveStatusRegion />
      <Screen path={path} />
    </div>
  );
}

export type FlowProps = { profile: Profile; start: string; seed?: Seed; locale?: "es" | "en" };
function fixtures() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  resetCompetitionsStoryRequests();
  configureOrganizationsStory({ profile: { ...STORY_ORGANIZATION_PROFILE, name: "Liga Norte" } });
  const item = exploreCompetitionFixture({ competition: { status: "registration" } });
  seedExploreAccess(client, item.competition, false);
  configureCompetitionsStory({
    explore: explorePageFixture([item]),
    exploreDetail: item,
    competitions: { competitions: [] },
    application: { application: null },
    organizationCompetitions: { competitions: [] },
    organizationTeams: { teams: [] },
  });
  configureEntryInvitationsStory({});
  configurePlayerStory({
    profile: playerProfileFixture({
      gameAccounts: [playerGameAccountFixture()],
      externalClubs: [playerExternalClubFixture({ externalClubName: "Fera Night Owls" })],
    }),
    rosterInvitations: playerRosterInvitationsFixture(),
  });
  client.setQueryData(queryKeys.activities.mine({ limit: RECENT_ACTIVITY_LIMIT }), {
    activities: [],
    nextCursor: null,
  });
  client.setQueryData(
    queryKeys.activities.mine({
      status: "open",
      requiresAction: true,
      limit: PENDING_ACTIVITY_LIMIT,
    }),
    { activities: [], nextCursor: null },
  );
  configurePlayerMatchesStory({ recent: localMatches() });
  configurePlayerStatisticsStory({
    profile: { status: "ready", profile: gameProfileReadyFixture() },
  });
  configurePlayerInsightsStory({
    insights: insightsFixture(),
    teammate: teammateComparisonFixture(),
    card: cardResponseFixture(),
  });
  setProviderHealthStoryScenario("ready");
  return client;
}

function Run({
  profile,
  start,
  seed = "ready",
  locale = "es",
  restart,
}: FlowProps & { restart: () => void }) {
  const [league, setLeague] = useState(() => seedLeague(seed));
  const [client] = useState(fixtures);
  const [router] = useState(() => {
    const root = createRootRoute({ component: Shell });
    const fixture = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/competitions/$competitionId/fixture",
    });
    const route = createRoute({ getParentRoute: () => root, path: "$" });
    return createRouter({
      history: createMemoryHistory({ initialEntries: [start] }),
      routeTree: root.addChildren([fixture, route]),
    });
  });
  const update: Session["update"] = (patch, event) =>
    setLeague((previous) => ({
      ...previous,
      ...patch,
      log: event ? [...previous.log, event] : previous.log,
    }));
  return (
    <FlowContext value={{ profile: league.activeProfile ?? profile, league, update, restart }}>
      <QueryClientProvider client={client}>
        <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
          <RouterProvider router={router} />
        </I18nProvider>
      </QueryClientProvider>
    </FlowContext>
  );
}
export function Flow(props: FlowProps) {
  const [version, setVersion] = useState(0);
  return (
    <Run
      {...props}
      key={JSON.stringify([props, version])}
      restart={() => {
        resetApi();
        setVersion((v) => v + 1);
      }}
    />
  );
}

let resetApi = () => {};
export function installFlowApi({ args }: { args: FlowProps }) {
  const original = window.fetch;
  let api = createFlowApi(args.profile, args.seed ?? "ready");
  resetApi = () => {
    api = createFlowApi(args.profile, args.seed ?? "ready");
  };
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (!url.pathname.startsWith("/api/")) return original(input, init);
    const request = new Request(input, init);
    return api(url, request.method, (await request.text()) || "{}");
  };
  return () => {
    window.fetch = original;
    resetApi = () => {};
  };
}
