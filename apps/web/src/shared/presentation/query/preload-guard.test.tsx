// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import { SHELL_PERMISSIONS } from "@/context/permissions.ts";
import { createAppQueryClient } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CompetitionFixtureRoute } from "@/modules/scheduling/presentation/competition-fixture-page.tsx";
import { preloadCompetitionFixture } from "@/modules/scheduling/presentation/competition-fixture-queries.ts";
import { swissFixture } from "@/modules/scheduling/presentation/competition-fixture.fixtures.ts";
import { CompetitionRankingsRoute } from "@/modules/statistics/presentation/competition-rankings/competition-rankings-page.tsx";
import { preloadCompetitionRankings } from "@/modules/statistics/presentation/competition-rankings/competition-rankings-queries.ts";
import {
  rankingsFixture,
  teamDetailFixture,
} from "@/modules/statistics/presentation/competition-rankings/competition-rankings.fixtures.ts";
import { preloadMatchCenter } from "@/modules/results/presentation/match-center-query.ts";

const { session } = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("@/modules/identity/auth-client.ts", () => ({
  authClient: { $store: { atoms: { session: { get: session } } } },
}));

const ACTOR_ID = "actor-1";
const ORG_ID = "org-1";
const COMP_ID = "competition-1";

function settledSession(actorId: string | null = ACTOR_ID) {
  return {
    data: actorId ? { actorId } : null,
    isPending: false,
    isRefetching: false,
    error: null,
  };
}

function seedAuthorizedCompetitionAccess(
  client: QueryClient,
  {
    actorId = ACTOR_ID,
    organizationId = ORG_ID,
    competitionId = COMP_ID,
    allowed = [COMPETITION_PERMISSION.read, STATISTICS_PERMISSION.read] as readonly string[],
  } = {},
) {
  client.setQueryData(
    queryKeys.authorization.effectiveAccess({ organizationId, competitionId }, SHELL_PERMISSIONS),
    {
      actorId,
      scope: { organizationId, competitionId },
      roles: [],
      permissions: SHELL_PERMISSIONS.map((permission) => ({
        permission,
        allowed: allowed.includes(permission),
        decidedAt: "competition" as const,
      })),
    },
  );
  client.setQueryData(queryKeys.identity.onboardingStatus(), {
    completed: true,
    completedAt: "2026-09-01T00:00:00.000Z",
    version: 1,
    path: "organization",
    currentStep: null,
  });
  client.setQueryData(queryKeys.identity.accountDeletion(), {
    deletion: { status: "active" },
    blockers: [],
  });
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    media: "",
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  session.mockReset();
});

describe("private competition route loader preloads", () => {
  it("advances Fixture read on hover/focus and enters without duplicating the request", async () => {
    session.mockReturnValue(settledSession());
    const client = createAppQueryClient();
    seedAuthorizedCompetitionAccess(client);
    const fixtureReads: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), "https://web.test");
        if (url.pathname.endsWith("/fixture")) {
          fixtureReads.push(url.pathname);
          return Response.json(swissFixture);
        }
        return Response.json({ code: "api.not_found" }, { status: 404 });
      }),
    );

    const root = createRootRoute({ component: Outlet });
    const home = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/competitions/$competitionId",
      component: () => (
        <Link
          params={{ orgId: ORG_ID, competitionId: COMP_ID }}
          to="/orgs/$orgId/competitions/$competitionId/fixture"
        >
          Ver fixture
        </Link>
      ),
    });
    const fixture = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/competitions/$competitionId/fixture",
      preloadStaleTime: 0,
      loader: ({ params }) => {
        preloadCompetitionFixture(client, params);
      },
      component: () => <CompetitionFixtureRoute competitionId={COMP_ID} organizationId={ORG_ID} />,
    });
    const router = createRouter({
      routeTree: root.addChildren([home, fixture]),
      defaultPreload: "intent",
      history: createMemoryHistory({
        initialEntries: [`/orgs/${ORG_ID}/competitions/${COMP_ID}`],
      }),
    });

    render(
      <QueryClientProvider client={client}>
        <SessionActorContext value={ACTOR_ID}>
          <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
            <RouterProvider router={router} />
          </I18nProvider>
        </SessionActorContext>
      </QueryClientProvider>,
    );

    const link = await screen.findByRole("link", { name: "Ver fixture" });
    expect(fixtureReads).toHaveLength(0);

    fireEvent.mouseEnter(link);
    await waitFor(() => expect(fixtureReads).toHaveLength(1));

    fireEvent.click(link);
    expect(await screen.findByRole("heading", { name: "Fase suiza" })).toBeTruthy();
    expect(fixtureReads).toHaveLength(1);
  });

  it("advances Rankings read on focus and enters without duplicating the request", async () => {
    session.mockReturnValue(settledSession());
    const client = createAppQueryClient();
    seedAuthorizedCompetitionAccess(client);
    const rankingsReads: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), "https://web.test");
        if (url.pathname.endsWith("/rankings")) {
          rankingsReads.push(url.pathname);
          return Response.json(rankingsFixture);
        }
        const team = url.pathname.match(/team-management\/([^/]+)$/);
        if (team) return Response.json(teamDetailFixture(decodeURIComponent(team[1]!)));
        return Response.json({ code: "api.not_found" }, { status: 404 });
      }),
    );

    const root = createRootRoute({ component: Outlet });
    const home = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/competitions/$competitionId",
      component: () => (
        <Link
          params={{ orgId: ORG_ID, competitionId: COMP_ID }}
          to="/orgs/$orgId/competitions/$competitionId/rankings"
        >
          Ver rankings
        </Link>
      ),
    });
    const rankings = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/competitions/$competitionId/rankings",
      preloadStaleTime: 0,
      loader: ({ params }) => {
        preloadCompetitionRankings(client, params);
      },
      component: () => (
        <CompetitionRankingsRoute
          competitionId={COMP_ID}
          onRankingKindChange={() => undefined}
          organizationId={ORG_ID}
          rankingKind="scorer"
        />
      ),
    });
    const router = createRouter({
      routeTree: root.addChildren([home, rankings]),
      defaultPreload: "intent",
      history: createMemoryHistory({
        initialEntries: [`/orgs/${ORG_ID}/competitions/${COMP_ID}`],
      }),
    });

    render(
      <QueryClientProvider client={client}>
        <SessionActorContext value={ACTOR_ID}>
          <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
            <RouterProvider router={router} />
          </I18nProvider>
        </SessionActorContext>
      </QueryClientProvider>,
    );

    const link = await screen.findByRole("link", { name: "Ver rankings" });
    expect(rankingsReads).toHaveLength(0);

    fireEvent.focus(link);
    await waitFor(() => expect(rankingsReads).toHaveLength(1));

    fireEvent.click(link);
    expect((await screen.findAllByText("Lucía Pérez")).length).toBeGreaterThan(0);
    expect(rankingsReads).toHaveLength(1);
  });

  it("blocks Fixture, Rankings and Match Center preloads when session, scope or _app gates are not authorized", () => {
    const fetchSpy = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetchSpy);
    const params = { orgId: ORG_ID, competitionId: COMP_ID };

    // 1. Unauthenticated / unsettled session
    const client = createAppQueryClient();
    seedAuthorizedCompetitionAccess(client);
    session.mockReturnValue(null);
    preloadCompetitionFixture(client, params);
    preloadCompetitionRankings(client, params);
    expect(fetchSpy).not.toHaveBeenCalled();

    // 2. Actor mismatch between session and cached effective-access
    session.mockReturnValue(settledSession("actor-2"));
    preloadCompetitionFixture(client, params);
    preloadCompetitionRankings(client, params);
    expect(fetchSpy).not.toHaveBeenCalled();

    // 3. Wrong competition scope
    session.mockReturnValue(settledSession(ACTOR_ID));
    preloadCompetitionFixture(client, { orgId: ORG_ID, competitionId: "other-comp" });
    preloadCompetitionRankings(client, { orgId: ORG_ID, competitionId: "other-comp" });
    expect(fetchSpy).not.toHaveBeenCalled();

    // 4. Missing required permission (e.g. statistics.read denied for Rankings)
    const deniedClient = createAppQueryClient();
    seedAuthorizedCompetitionAccess(deniedClient, { allowed: [COMPETITION_PERMISSION.read] });
    preloadCompetitionRankings(deniedClient, params);
    expect(fetchSpy).not.toHaveBeenCalled();

    // 5. Incomplete onboarding blocks `_app` loaders
    const onboardingBlocked = createAppQueryClient();
    seedAuthorizedCompetitionAccess(onboardingBlocked);
    onboardingBlocked.setQueryData(queryKeys.identity.onboardingStatus(), {
      completed: false,
      completedAt: null,
      version: 1,
      path: "player",
      currentStep: "intention",
    });
    preloadCompetitionFixture(onboardingBlocked, params);
    preloadCompetitionRankings(onboardingBlocked, params);
    preloadMatchCenter(onboardingBlocked, { ...params, encounterId: "encounter-1" });
    expect(fetchSpy).not.toHaveBeenCalled();

    // 6. Pending account deletion grace period blocks `_app` loaders
    const deletionBlocked = createAppQueryClient();
    seedAuthorizedCompetitionAccess(deletionBlocked);
    deletionBlocked.setQueryData(queryKeys.identity.accountDeletion(), {
      deletion: {
        status: "pending",
        requestedAt: "2026-10-01T00:00:00.000Z",
        scheduledFor: "2026-11-01T00:00:00.000Z",
      },
      blockers: [],
    });
    preloadCompetitionFixture(deletionBlocked, params);
    preloadCompetitionRankings(deletionBlocked, params);
    preloadMatchCenter(deletionBlocked, { ...params, encounterId: "encounter-1" });
    expect(fetchSpy).not.toHaveBeenCalled();

    // 7. Competition-scoped denial overrides an organization-level allow even when competition is cached
    const compDenied = createAppQueryClient();
    seedAuthorizedCompetitionAccess(compDenied, { allowed: [] });
    compDenied.setQueryData(
      queryKeys.authorization.effectiveAccess({ organizationId: ORG_ID }, SHELL_PERMISSIONS),
      {
        actorId: ACTOR_ID,
        scope: { organizationId: ORG_ID },
        roles: [],
        permissions: SHELL_PERMISSIONS.map((permission) => ({
          permission,
          allowed: true,
          decidedAt: "organization" as const,
        })),
      },
    );
    compDenied.setQueryData(queryKeys.competitions.byOrganizationSelector(ORG_ID), {
      competitions: [{ id: COMP_ID, organizationId: ORG_ID }],
    });
    preloadCompetitionFixture(compDenied, params);
    preloadCompetitionRankings(compDenied, params);
    expect(fetchSpy).not.toHaveBeenCalled();

    // 8. Team-scoped grant alone never authorizes competition-wide Fixture or Rankings preload
    const teamOnlyClient = createAppQueryClient();
    teamOnlyClient.setQueryData(
      queryKeys.authorization.effectiveAccess(
        { organizationId: ORG_ID, competitionId: COMP_ID, teamId: "team-1" },
        SHELL_PERMISSIONS,
      ),
      {
        actorId: ACTOR_ID,
        scope: { organizationId: ORG_ID, competitionId: COMP_ID, teamId: "team-1" },
        roles: [],
        permissions: SHELL_PERMISSIONS.map((permission) => ({
          permission,
          allowed: true,
          decidedAt: "team" as const,
        })),
      },
    );
    teamOnlyClient.setQueryData(queryKeys.identity.onboardingStatus(), {
      completed: true,
      completedAt: "2026-09-01T00:00:00.000Z",
      version: 1,
      path: "organization",
      currentStep: null,
    });
    preloadCompetitionFixture(teamOnlyClient, params);
    preloadCompetitionRankings(teamOnlyClient, params);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("does not let an error on an unrelated permission query block Fixture preload", async () => {
    session.mockReturnValue(settledSession());
    const client = createAppQueryClient();
    seedAuthorizedCompetitionAccess(client);
    // Simulate a 503 error on a statistics-only effective-access query for the same competition.
    await client
      .fetchQuery({
        queryKey: queryKeys.authorization.effectiveAccess(
          { organizationId: ORG_ID, competitionId: COMP_ID },
          [STATISTICS_PERMISSION.read],
        ),
        retry: false,
        queryFn: () => Promise.reject(new Error("effective-access:503")),
      })
      .catch(() => undefined);

    const fixtureReads: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), "https://web.test");
        if (url.pathname.endsWith("/fixture")) {
          fixtureReads.push(url.pathname);
          return Response.json(swissFixture);
        }
        return Response.json({}, { status: 404 });
      }),
    );

    // Rankings requires statistics.read -> still blocked by the erroring statistics probe.
    preloadCompetitionRankings(client, { orgId: ORG_ID, competitionId: COMP_ID });
    expect(fixtureReads).toHaveLength(0);

    // Fixture requires competitions.read -> allowed because the shell probe has a fresh allow.
    preloadCompetitionFixture(client, { orgId: ORG_ID, competitionId: COMP_ID });
    await waitFor(() => expect(fixtureReads).toHaveLength(1));
  });
});
