// @vitest-environment jsdom

import type { GetPublicStandingsResponse, GetPublicTeamsResponse } from "@futrob/api-contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { portalRefFixture, publicStandingsFixture } from "./public-portal.fixtures.ts";
import type { PortalRead } from "./public-portal-model.ts";
import { sectionData } from "./public-portal-route.tsx";

const portalServer = vi.hoisted(() => ({
  getPublicPortalBracket: vi.fn(),
  getPublicPortalCalendar: vi.fn(),
  getPublicPortalCompetition: vi.fn(),
  getPublicPortalRanking: vi.fn(),
  getPublicPortalRules: vi.fn(),
  getPublicPortalStandings: vi.fn<() => Promise<PortalRead<GetPublicStandingsResponse>>>(),
  getPublicPortalTeams: vi.fn<() => Promise<PortalRead<GetPublicTeamsResponse>>>(),
}));

vi.mock("@/modules/public-portal/server/public-portal.functions.ts", () => portalServer);

const { Route: PortalLayoutRoute } = await import("@/routes/$organizationSlug/$competitionKey.tsx");
const { Route: PortalCoverRoute } =
  await import("@/routes/$organizationSlug/$competitionKey/index.tsx");
const { Route: PortalTeamsRoute } =
  await import("@/routes/$organizationSlug/$competitionKey/teams.tsx");

type Read = PortalRead<{ readonly value: string }>;

const ready = (value: string): Read => ({ status: "ready", data: { value } });
const failed: Read = { status: "error" } as Read;

const TEAMS: GetPublicTeamsResponse["teams"] = [{ name: "Atlético Norte" }, { name: "Real Sur" }];

afterEach(() => {
  vi.clearAllMocks();
});

/**
 * A portal-like tree: `/` stands in for another tab and `SECTION` for a cached portal section.
 * The section borrows a registered path so navigation type-checks against the app's router.
 */
const SECTION = "/pricing";

function portalRouter(loader: (preload: boolean) => unknown) {
  const rootRoute = createRootRoute();
  const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: "/" });
  const sectionRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: SECTION,
    staleTime: 30_000,
    loader: ({ preload }) => loader(preload),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, sectionRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    defaultPreload: "intent",
  });
  const section = () => router.state.matches.find((match) => match.routeId === SECTION);
  return { router, section };
}

/** Mounts the real Teams route options (`preload`, `staleTime`, `loader`) under its path. */
function realTeamsRouter() {
  const rootRoute = createRootRoute();
  const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: "/" });
  const competitionRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/$organizationSlug/$competitionKey",
  });
  // Typed against the app's generated route tree, so loosen for this isolated test tree.
  const realTeams = PortalTeamsRoute.options as unknown as Parameters<typeof createRoute>[0];
  const teamsRoute = createRoute({
    getParentRoute: () => competitionRoute,
    path: "/teams",
    preload: realTeams.preload,
    staleTime: realTeams.staleTime,
    loader: realTeams.loader,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, competitionRoute.addChildren([teamsRoute])]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    defaultPreload: "intent",
  });
  const teamsMatch = () => router.state.matches.find((match) => match.routeId === teamsRoute.id);
  return { router, teamsMatch };
}

describe("portal section loaders", () => {
  it("reads again on the click when the hover preload failed", async () => {
    let read = failed;
    const loader = vi.fn(() => sectionData(read));
    const { router, section } = portalRouter(loader);
    await router.load();

    await router.preloadRoute({ to: SECTION });
    read = ready("recovered");
    await router.navigate({ to: SECTION });

    expect(loader).toHaveBeenCalledTimes(2);
    expect(section()?.loaderData).toEqual({ value: "recovered" });
  });

  it("reads again when the visitor returns to a failed tab within the cache window", async () => {
    let read = failed;
    const loader = vi.fn(() => sectionData(read));
    const { router, section } = portalRouter(loader);
    await router.load();

    await router.navigate({ to: SECTION });
    expect(section()?.status).toBe("error");
    await router.navigate({ to: "/" });
    read = ready("recovered");
    await router.navigate({ to: SECTION });

    expect(loader).toHaveBeenCalledTimes(2);
    expect(section()?.loaderData).toEqual({ value: "recovered" });
  });

  it("still reuses a successful read within the cache window", async () => {
    const loader = vi.fn(() => sectionData(ready("standings")));
    const { router } = portalRouter(loader);
    await router.load();

    await router.navigate({ to: SECTION });
    await router.navigate({ to: "/" });
    await router.navigate({ to: SECTION });

    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("skips hover preload on the real Teams route and keeps teams when standings fails on navigation", async () => {
    portalServer.getPublicPortalTeams.mockResolvedValue({
      status: "ready",
      data: { teams: TEAMS },
    });
    portalServer.getPublicPortalStandings.mockResolvedValue({ status: "error" });

    const { router, teamsMatch } = realTeamsRouter();
    await router.load();

    await router.preloadRoute({
      to: "/$organizationSlug/$competitionKey/teams",
      params: portalRefFixture,
    });
    expect(portalServer.getPublicPortalTeams).not.toHaveBeenCalled();
    expect(portalServer.getPublicPortalStandings).not.toHaveBeenCalled();

    await router.navigate({
      to: "/$organizationSlug/$competitionKey/teams",
      params: portalRefFixture,
    });
    expect(portalServer.getPublicPortalTeams).toHaveBeenCalledTimes(1);
    expect(portalServer.getPublicPortalStandings).toHaveBeenCalledTimes(1);
    expect(teamsMatch()?.status).toBe("success");
    expect(teamsMatch()?.loaderData).toEqual({ teams: TEAMS, standings: null });
  });

  it("fetches fresh standings on navigation after a hover preload without caching a degraded response", async () => {
    portalServer.getPublicPortalTeams.mockResolvedValue({
      status: "ready",
      data: { teams: TEAMS },
    });
    portalServer.getPublicPortalStandings.mockResolvedValueOnce({ status: "error" });

    const { router, teamsMatch } = realTeamsRouter();
    await router.load();

    await router.preloadRoute({
      to: "/$organizationSlug/$competitionKey/teams",
      params: portalRefFixture,
    });
    expect(portalServer.getPublicPortalTeams).not.toHaveBeenCalled();
    expect(portalServer.getPublicPortalStandings).not.toHaveBeenCalled();

    portalServer.getPublicPortalStandings.mockReset();
    portalServer.getPublicPortalStandings.mockResolvedValue({
      status: "ready",
      data: { standings: publicStandingsFixture },
    });

    await router.navigate({
      to: "/$organizationSlug/$competitionKey/teams",
      params: portalRefFixture,
    });
    expect(portalServer.getPublicPortalTeams).toHaveBeenCalledTimes(1);
    expect(portalServer.getPublicPortalStandings).toHaveBeenCalledTimes(1);
    expect(teamsMatch()?.status).toBe("success");
    expect(teamsMatch()?.loaderData).toEqual({ teams: TEAMS, standings: publicStandingsFixture });
  });

  it("disables preload on all partial-degradation portal routes", () => {
    expect(PortalLayoutRoute.options.preload).toBe(false);
    expect(PortalCoverRoute.options.preload).toBe(false);
    expect(PortalTeamsRoute.options.preload).toBe(false);
  });
});
