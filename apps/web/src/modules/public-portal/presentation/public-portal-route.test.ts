// @vitest-environment jsdom

import type {
  GetPublicCoverResponse,
  GetPublicOrganizationResponse,
  GetPublicStandingsResponse,
  GetPublicTeamResponse,
  GetPublicTeamsResponse,
} from "@futrob/api-contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  portalRefFixture,
  publicCalendarFixture,
  publicCompetitionFixture,
  publicOrganizationFixture,
  publicResultFixture,
  publicStandingsFixture,
  publicTeamFixture,
} from "./public-portal.fixtures.ts";
import type { PortalRead } from "./public-portal-model.ts";
import { sectionData } from "./public-portal-route.tsx";

const portalServer = vi.hoisted(() => ({
  getPublicPortalBracket: vi.fn(),
  getPublicPortalCalendar: vi.fn(),
  getPublicPortalCompetition: vi.fn(),
  getPublicPortalCover: vi.fn<() => Promise<PortalRead<GetPublicCoverResponse>>>(),
  getPublicPortalRanking: vi.fn(),
  getPublicPortalRules: vi.fn(),
  getPublicPortalResult: vi.fn(),
  getPublicPortalStandings: vi.fn<() => Promise<PortalRead<GetPublicStandingsResponse>>>(),
  getPublicPortalTeams: vi.fn<() => Promise<PortalRead<GetPublicTeamsResponse>>>(),
  getPublicPortalTeam: vi.fn<() => Promise<PortalRead<GetPublicTeamResponse>>>(),
  getPublicPortalOrganization: vi.fn<() => Promise<PortalRead<GetPublicOrganizationResponse>>>(),
}));

vi.mock("@/shared/infrastructure/seo/site-origin.ts", () => ({
  getSiteOrigin: () => "https://futrob.app",
}));

vi.mock("@/modules/public-portal/server/public-portal.functions.ts", () => portalServer);

const { Route: PortalLayoutRoute } = await import("@/routes/$organizationSlug/$competitionKey.tsx");
const { Route: PortalCoverRoute } =
  await import("@/routes/$organizationSlug/$competitionKey/index.tsx");
const { Route: PortalRulesRoute } =
  await import("@/routes/$organizationSlug/$competitionKey/rules.tsx");
const { Route: PortalTeamsRoute } =
  await import("@/routes/$organizationSlug/$competitionKey/teams.tsx");

const { Route: PortalTeamRoute } =
  await import("@/routes/$organizationSlug/$competitionKey/teams_.$teamRef.tsx");
const { Route: PortalResultRoute } =
  await import("@/routes/$organizationSlug/$competitionKey_.results.$resultRef.tsx");
const { Route: PortalOrganizationRoute } = await import("@/routes/$organizationSlug/index.tsx");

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

/** Mounts a real page route's loader and head at `path`, alone under the root. */
function realPageRouter(route: { readonly options: unknown }, path: string, initialEntry: string) {
  const rootRoute = createRootRoute();
  const createPage = createRoute<unknown, typeof rootRoute, string>;
  const options = route.options as Parameters<typeof createPage>[0];
  const page = createPage({
    getParentRoute: () => rootRoute,
    path,
    loader: options.loader,
    head: options.head,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([page]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  const match = () => router.state.matches.find((candidate) => candidate.routeId === page.id);
  return { router, match };
}

describe("team and organization page loaders", () => {
  it("serves a team page, and answers not found for an unknown or malformed reference", async () => {
    portalServer.getPublicPortalTeam.mockResolvedValue({
      status: "ready",
      data: { team: publicTeamFixture },
    });
    const ready = realPageRouter(
      PortalTeamRoute,
      "/$organizationSlug/$competitionKey/teams/$teamRef",
      "/liga-norte/cmp_apertura/teams/Zk3pQ9wX1aB2",
    );
    await ready.router.load();
    expect(ready.match()?.loaderData).toEqual({ team: publicTeamFixture });
    expect(portalServer.getPublicPortalTeam).toHaveBeenCalledWith({
      data: { ...portalRefFixture, teamRef: "Zk3pQ9wX1aB2" },
    });

    portalServer.getPublicPortalTeam.mockResolvedValue({ status: "not_found" });
    const unknown = realPageRouter(
      PortalTeamRoute,
      "/$organizationSlug/$competitionKey/teams/$teamRef",
      "/liga-norte/cmp_apertura/teams/nadie",
    );
    await unknown.router.load();
    expect(unknown.match()?.status).toBe("notFound");

    portalServer.getPublicPortalTeam.mockClear();
    const malformed = realPageRouter(
      PortalTeamRoute,
      "/$organizationSlug/$competitionKey/teams/$teamRef",
      "/liga-norte/cmp_apertura/teams/no%20valid%20ref",
    );
    await malformed.router.load();
    expect(malformed.match()?.status).toBe("notFound");
    expect(portalServer.getPublicPortalTeam).not.toHaveBeenCalled();
  });

  it("keeps a failed team read retryable instead of calling the team missing", async () => {
    portalServer.getPublicPortalTeam.mockResolvedValue({ status: "error" });
    const { match, router } = realPageRouter(
      PortalTeamRoute,
      "/$organizationSlug/$competitionKey/teams/$teamRef",
      "/liga-norte/cmp_apertura/teams/Zk3pQ9wX1aB2",
    );
    await router.load();
    expect(match()?.status).toBe("error");
  });

  it("serves the organization page with its listed competitions, not found, or a retryable error", async () => {
    portalServer.getPublicPortalOrganization.mockResolvedValue({
      status: "ready",
      data: publicOrganizationFixture,
    });
    const ready = realPageRouter(PortalOrganizationRoute, "/$organizationSlug/", "/liga-norte");
    await ready.router.load();
    expect(ready.match()?.loaderData).toEqual({
      ...publicOrganizationFixture,
      origin: "https://futrob.app",
    });

    portalServer.getPublicPortalOrganization.mockResolvedValue({ status: "not_found" });
    const missing = realPageRouter(PortalOrganizationRoute, "/$organizationSlug/", "/nadie");
    await missing.router.load();
    expect(missing.match()?.status).toBe("notFound");

    portalServer.getPublicPortalOrganization.mockResolvedValue({ status: "error" });
    const failed = realPageRouter(PortalOrganizationRoute, "/$organizationSlug/", "/liga-norte");
    await failed.router.load();
    expect(failed.match()?.status).toBe("error");
  });

  it("loads the public cover with a single getPublicPortalCover call on cold index SSR (#406)", async () => {
    const coverData: GetPublicCoverResponse = {
      competition: {
        ...publicCompetitionFixture,
        progress: { official: 1, total: 3, percent: 33, completed: false },
        championName: null,
      },
      standings: publicStandingsFixture,
      calendar: { timeZone: "America/Lima", entries: [...publicCalendarFixture] },
      rankings: {
        scorer: { kind: "scorer", rows: [], updatedAt: null },
        assister: { kind: "assister", rows: [], updatedAt: null },
        rating: { kind: "rating", rows: [], updatedAt: null },
      },
    };
    portalServer.getPublicPortalCover.mockResolvedValue({ status: "ready", data: coverData });

    const { router, layoutRoute, indexRoute } = coldPortalRouter();

    await router.load();

    expect(portalServer.getPublicPortalCover).toHaveBeenCalledTimes(1);
    expect(portalServer.getPublicPortalCompetition).not.toHaveBeenCalled();
    const layoutMatch = router.state.matches.find((match) => match.routeId === layoutRoute.id);
    expect(layoutMatch?.status).toBe("success");
    const indexMatch = router.state.matches.find((match) => match.routeId === indexRoute.id);
    expect(indexMatch?.loaderData).toMatchObject({ cover: coverData, failed: false });
  });

  it("keeps the portal layout when the cold cover read fails and shows the error in the cover (#406)", async () => {
    portalServer.getPublicPortalCover.mockResolvedValue({ status: "error" });
    portalServer.getPublicPortalCompetition.mockResolvedValue({
      status: "ready",
      data: { competition: publicCompetitionFixture },
    });
    const { router, layoutRoute, indexRoute } = coldPortalRouter();

    await router.load();

    expect(portalServer.getPublicPortalCover).toHaveBeenCalledTimes(1);
    expect(portalServer.getPublicPortalCompetition).toHaveBeenCalledTimes(1);
    const layoutMatch = router.state.matches.find((match) => match.routeId === layoutRoute.id);
    expect(layoutMatch?.status).toBe("success");
    expect(layoutMatch?.loaderData).toMatchObject({ competition: publicCompetitionFixture });
    const indexMatch = router.state.matches.find((match) => match.routeId === indexRoute.id);
    expect(indexMatch?.loaderData).toEqual({ cover: null, failed: true, leaders: [] });
  });
});

describe("rules page metadata", () => {
  it("drops the competition preview if the rules disappear after the layout loads", async () => {
    portalServer.getPublicPortalCompetition.mockResolvedValue({
      status: "ready",
      data: { competition: publicCompetitionFixture },
    });
    portalServer.getPublicPortalRules.mockResolvedValue({ status: "not_found" });
    const { router, layoutRoute } = coldPortalRouter("/rules");
    await router.load();
    const layout = router.state.matches.find((match) => match.routeId === layoutRoute.id);
    expect(layout?.status).toBe("notFound");
    expect(layout?.meta).toContainEqual({ name: "robots", content: "noindex, nofollow" });
    expect(layout?.meta).not.toContainEqual(expect.objectContaining({ property: "og:title" }));
    expect(layout?.links ?? []).toEqual([]);
  });
});

/** Real portal layout, cover and rules options on a fresh navigation. */
function coldPortalRouter(section = "") {
  const rootRoute = createRootRoute();
  const realLayout = PortalLayoutRoute.options as unknown as Parameters<typeof createRoute>[0];
  const realIndex = PortalCoverRoute.options as unknown as Parameters<typeof createRoute>[0];
  type LayoutHeadContext = Parameters<NonNullable<typeof PortalLayoutRoute.options.head>>[0];
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/$organizationSlug/$competitionKey",
    loader: realLayout.loader,
    // The isolated router has the same loader and params but a different generated route tree.
    head: (context) =>
      PortalLayoutRoute.options.head?.(context as unknown as LayoutHeadContext) ?? {},
    notFoundComponent: realLayout.notFoundComponent,
  });
  const indexRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: "/",
    loader: realIndex.loader,
  });
  const realRules = PortalRulesRoute.options as unknown as Parameters<typeof createRoute>[0];
  const rulesRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: "/rules",
    loader: realRules.loader,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([layoutRoute.addChildren([indexRoute, rulesRoute])]),
    history: createMemoryHistory({ initialEntries: [`/liga-norte/cmp_apertura${section}`] }),
  });
  return { router, layoutRoute, indexRoute };
}

describe("standalone public result links", () => {
  function resultPage(ref = publicResultFixture.ref) {
    return realPageRouter(
      PortalResultRoute,
      "/$organizationSlug/$competitionKey/results/$resultRef",
      `/liga-norte/cmp_apertura/results/${ref}`,
    );
  }

  it("rereads after withdrawal without borrowing the unlisted competition layout", async () => {
    portalServer.getPublicPortalResult
      .mockResolvedValueOnce({ status: "ready", data: { result: publicResultFixture } })
      .mockResolvedValueOnce({ status: "not_found" });
    const page = resultPage();
    await page.router.load();
    expect(page.match()?.loaderData).toEqual({
      ref: portalRefFixture,
      result: publicResultFixture,
    });
    expect(portalServer.getPublicPortalResult).toHaveBeenCalledWith({
      data: { ...portalRefFixture, resultRef: publicResultFixture.ref },
    });
    await page.router.invalidate({ sync: true });
    expect(page.match()?.status).toBe("notFound");
    expect(portalServer.getPublicPortalCompetition).not.toHaveBeenCalled();
  });

  it.each(["not_found", "error"] as const)(
    "discards stale link metadata when the refresh returns %s",
    async (status) => {
      portalServer.getPublicPortalResult
        .mockResolvedValueOnce({
          status: "ready",
          data: { result: publicResultFixture, socialPreview: true },
        })
        .mockResolvedValueOnce({ status });
      const page = resultPage();
      await page.router.load();
      expect(page.match()?.meta).toContainEqual(
        expect.objectContaining({
          property: "og:image",
          content: expect.stringContaining(publicResultFixture.version),
        }),
      );
      await page.router.invalidate({ sync: true });
      expect(page.match()?.meta).toContainEqual({ name: "robots", content: "noindex, nofollow" });
      expect(JSON.stringify(page.match()?.meta)).not.toContain(publicResultFixture.home.name);
      expect(page.match()?.links).toBeUndefined();
    },
  );

  it("rejects malformed references before reading and preserves retryable errors", async () => {
    const malformed = resultPage("private");
    await malformed.router.load();
    expect(malformed.match()?.status).toBe("notFound");
    expect(portalServer.getPublicPortalResult).not.toHaveBeenCalled();
    portalServer.getPublicPortalResult.mockResolvedValueOnce({ status: "error" });
    const page = resultPage();
    await page.router.load();
    expect(page.match()?.status).toBe("error");
  });
});
