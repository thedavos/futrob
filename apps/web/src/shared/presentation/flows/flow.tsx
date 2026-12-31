import { captainDetailFixture } from "@/modules/teams/presentation/captain/captain-story-frame.tsx";
import { teamSummaryFixture } from "@/modules/teams/presentation/competition-teams-view.fixtures.ts";
import { ShellActionBarProvider, ShellActionBarHost } from "../shell/shell-action-bar.tsx";
import { accessibleCompetitionFixture } from "@/modules/player-home/presentation/player-home-page.fixtures.ts";
import {
  overviewCompetition,
  overviewEncounters,
  overviewEntries,
  overviewTeams,
} from "@/modules/competitions/presentation/overview/competition-overview.fixtures.ts";
import { leagueDraft } from "@/modules/competitions/presentation/competition-rules-fixtures.ts";
import {
  INVITATIONS_FIXTURE,
  MEMBERS_FIXTURE,
} from "@/modules/organizations/presentation/organization-members-page.fixtures.ts";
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
  playerTeamMembershipFixture,
  playerTeamsFixture,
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
  useFlow,
  type Profile,
  type Seed,
  type Session,
} from "./session.tsx";
import { createFlowApi } from "./flow-api.ts";
import { Toolbar, styles } from "./controls.tsx";
import { Player, localMatches } from "./player.tsx";
import { Organizer } from "./organizer.tsx";
import { Captain } from "./captain.tsx";
import { Match } from "./match.tsx";
import { Landing } from "./landing.tsx";
import { Portal } from "./portal.tsx";
import { Onboarding, Auth, Account } from "./identity.tsx";
import "@/styles.css";

function Admin({ path }: { path: string }) {
  const { league: l, profile } = useFlow();
  if (l.denied || profile !== "Admin") return <AdminAccessDenied />;

  if (path === "/admin/billing/disputes") return <DisputeCenter />;
  if (path === "/admin/provider-health") return <ProviderHealthPage />;
  return <PlanAdminRoute />;
}
function Screen({ path }: { path: string }) {
  if (path.startsWith("/onboarding")) return <Onboarding path={path} />;
  if (path.startsWith("/liga-norte"))
    return <Portal path={path.replace("/liga-norte/competition-1", "/liga-norte/cmp_apertura")} />;
  if (["/", "/terms", "/privacy", "/refunds", "/pricing"].includes(path))
    return <Landing path={path} />;
  if (
    path.startsWith("/account") ||
    path === "/restore" ||
    path === "/email/unsubscribe" ||
    path === "/player/profile"
  )
    return <Account path={path} />;
  if (["/signup", "/login", "/forgot-password", "/reset-password"].includes(path))
    return <Auth path={path} />;
  function page() {
    if (path === "/review-entry") return <Organizer path="/entries" />;
    if (path.startsWith("/admin")) return <Admin path={path} />;
    if (path.startsWith("/captain") || /\/team(\/(invitations|roster))?$/.test(path))
      return <Captain path={path} />;
    if (
      path === "/match" ||
      path === "/reschedule" ||
      path.includes("/encounters/") ||
      (path.includes("/competitions/") && path.includes("/matches/"))
    )
      return <Match key={path} path={path} />;
    if (
      path.startsWith("/orgs") ||
      ["/entries", "/teams", "/schedule", "/lifecycle", "/sanctions"].includes(path) ||
      (path.endsWith("/matches") && path.startsWith("/player/competitions/"))
    )
      return <Organizer path={path} />;
    return <Player path={path} />;
  }
  return (
    <ShellActionBarProvider>
      <div {...applyStyles(styles.frame)}>{page()}</div>
      <div {...applyStyles(styles.actionBar)}>
        <ShellActionBarHost />
      </div>
    </ShellActionBarProvider>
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
function fixtures(seed: Seed, update: Session["update"]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  resetCompetitionsStoryRequests();
  configureOrganizationsStory({
    members: MEMBERS_FIXTURE.map(({ id, name, email, joinedAt, role, access }) => ({
      actorId: id,
      displayName: name,
      email,
      joinedAt: joinedAt ?? "2026-08-01T12:00:00.000Z",
      role,
      access,
    })),
    invitations: INVITATIONS_FIXTURE,
    profile: { ...STORY_ORGANIZATION_PROFILE, name: "Liga Norte" },
  });
  const item = exploreCompetitionFixture({ competition: { status: "registration" } });
  seedExploreAccess(client, item.competition, false);
  const detail = captainDetailFixture();
  for (const id of ["competition-created", "competition-1"]) {
    client.setQueryData(queryKeys.teams.competitionManagementAll("org-story", id), {
      outcome: "value",
      value: id === "competition-created" ? overviewTeams : [teamSummaryFixture(detail)],
    });
    client.setQueryData(
      queryKeys.teams.competitionManagementDetail("org-story", id, detail.team.id),
      detail,
    );
    client.setQueryData(
      queryKeys.encounters.competitionForActor("org-story", id, null),
      overviewEncounters,
    );
  }
  configureCompetitionsStory({
    saveDraft: ({ competition, rules }) =>
      update({
        name: competition.name,
        format: competition.format,
        source: competition.resultSource,
        rules,
        stage: competition.status,
        games:
          rules.regularStage?.officialMatchesPerEncounter ??
          rules.knockoutStage?.officialMatchesPerEncounter ??
          1,
      }),
    organizationParticipants: Object.fromEntries(
      ["competition-1", "competition-created"].map((id) => [
        id,
        {
          participants: overviewEntries
            .filter((entry) => entry.status === "approved")
            .map((entry) => ({ ...entry, competitionId: id, organizationId: "org-story" })),
        },
      ]),
    ),
    explore: explorePageFixture([item]),
    exploreDetail: item,
    competitionDraft: {
      ...leagueDraft,
      competition: { ...leagueDraft.competition, organizationId: "org-story", id: "competition-1" },
    },
    competitions: {
      competitions: [
        accessibleCompetitionFixture({
          id: "competition-1",
          name: "Liga Norte Apertura",
          organizationId: "org-story",
        }),
      ],
    },
    application: { application: null },
    organizationCompetitions: {
      competitions:
        seed === "new"
          ? []
          : [
              {
                ...overviewCompetition,
                id: "competition-1",
                organizationId: "org-story",
                name: "Liga Norte Apertura",
              },
            ],
    },
    organizationTeams: {
      teams: overviewTeams.map(({ team }) => ({ ...team, organizationId: "org-story" })),
    },
  });
  configureEntryInvitationsStory({});
  configurePlayerStory({
    profile: playerProfileFixture({
      gameAccounts: [playerGameAccountFixture()],
      externalClubs: [playerExternalClubFixture({ externalClubName: "Fera Night Owls" })],
    }),
    teams: playerTeamsFixture({
      teams: [
        playerTeamMembershipFixture({
          team: { name: "Cuervos FC", id: "team-1", organizationId: "org-story" },
          competitionName: "Liga Norte Apertura",
          membership: { competitionId: "competition-1" },
        }),
      ],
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
  const update: Session["update"] = (patch, event) =>
    setLeague((previous) => ({
      ...previous,
      ...patch,
      log: event ? [...previous.log, event] : previous.log,
    }));
  const [client] = useState(() => fixtures(seed, update));
  const [router] = useState(() => {
    const root = createRootRoute({ component: Shell });
    const fixture = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/competitions/$competitionId/fixture",
    });
    const route = createRoute({ getParentRoute: () => root, path: "$" });
    return createRouter({
      history: createMemoryHistory({ initialEntries: [start] }),
      routeTree: root.addChildren([
        fixture,
        createRoute({
          getParentRoute: () => root,
          path: "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId",
        }),
        route,
      ]),
    });
  });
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
    configureCompetitionsStory({ saveDraft: null });
    window.fetch = original;
    resetApi = () => {};
  };
}
