// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen, within, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  GetMatchCenterResponse,
  ListCompetitionDisputesResponse,
  ListCompetitionEncountersResponse,
} from "@futrob/api-contracts";
import { appScrollRestoration } from "@/shared/presentation/scroll-restoration.ts";
import { HomeHero } from "@/modules/player-home/presentation/home-hero.tsx";
import { useMyNextEncounterQuery } from "@/modules/teams/presentation/player-queries.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  competitionEncountersSearchSchema,
  filtersFromSearch,
  searchFromFilters,
} from "./competition-encounters-model.ts";
import {
  competitionDisputesSearchSchema,
  disputeFiltersFromSearch,
  disputeSearchFromFilters,
} from "./competition-disputes-filters.ts";
import { CompetitionDisputesRoute } from "./competition-disputes-page.tsx";
import { CompetitionEncountersRoute } from "./competition-encounters-page.tsx";
import {
  encounterDetailSearchSchema,
  encounterListReturn,
  type EncounterListOrigin,
} from "./encounter-list-return.ts";
import { EncounterRoute } from "./encounter-route.tsx";
import { cachedEncounterHeader, preloadMatchCenter } from "./match-center-query.ts";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { leagueFixture } from "@/modules/scheduling/presentation/fixture-calendar.fixtures.ts";
import { matchCenterFixtures as fx } from "@futrob/sdk/testing";
import { noSelection, pendingSelection } from "./official-selection.fixtures.ts";
import { encounterView, readyCandidates, m1 } from "./encounter-page.fixtures.ts";

const { session } = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("@/modules/identity/auth-client.ts", () => ({
  authClient: { $store: { atoms: { session: { get: session } } } },
}));
const scope = {
  actorId: "actor-1",
  organizationId: "org-1",
  competitionId: "competition-1",
  encounterId: "encounter-1",
};
function readAccess(allowed: boolean) {
  return Response.json({
    actorId: scope.actorId,
    scope: {
      organizationId: scope.organizationId,
      competitionId: scope.competitionId,
      encounterId: scope.encounterId,
    },
    roles: [],
    permissions: [{ permission: "encounters.read", allowed, decidedAt: "encounter" }],
  });
}
function pendingResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((answer) => {
    resolve = answer;
  });
  return { promise, resolve };
}

function matchCenter(encounterId: string): GetMatchCenterResponse {
  return {
    encounter: encounterView({ encounterId }),
    candidates: { status: "ready", data: readyCandidates([m1]) },
    scheduleChanges: { status: "forbidden" },
    providerSync: null,
    access: { homeCanPropose: true, awayCanPropose: false, canApproveResults: false },
    teamSelections: {
      home: { status: "ready", data: noSelection() },
      away: { status: "not_applicable" },
    },
    operatorSelection: { status: "not_applicable" },
  };
}
function detail(encounterId: string) {
  return Response.json(matchCenter(encounterId));
}
const league = { id: "plan-1:stage:1", kind: "league", order: 1 } as const;

const list: ListCompetitionEncountersResponse = {
  competition: { id: "competition-1", name: "Liga Verify", timeZone: "America/Lima" },
  encounters: [
    {
      encounterId: "encounter-1",
      round: { id: "plan-1:stage:1:round:1", number: 1, total: 2, stage: league },
      scheduledStartAt: "2026-10-19T16:00:00.000Z",
      officialMatchCount: 1,
      resolutionMode: null,
      home: { teamId: "team-cuervos", name: "Cuervos FC" },
      away: { teamId: "team-maderas", name: "Maderas FC" },
      status: "official",
      administrativeKind: null,
      score: [{ homeGoals: 2, awayGoals: 1 }],
    },
    {
      encounterId: "encounter-2",
      round: { id: "plan-1:stage:1:round:2", number: 2, total: 2, stage: league },
      scheduledStartAt: "2026-10-26T16:00:00.000Z",
      officialMatchCount: 1,
      resolutionMode: null,
      home: { teamId: "team-halcones", name: "Halcones FC" },
      away: { teamId: "team-cuervos", name: "Cuervos FC" },
      status: "scheduled",
      administrativeKind: null,
      score: null,
    },
    {
      encounterId: "encounter-3",
      round: { id: "plan-1:stage:1:round:2", number: 2, total: 2, stage: league },
      scheduledStartAt: "2026-10-26T18:00:00.000Z",
      officialMatchCount: 1,
      resolutionMode: null,
      home: { teamId: "team-maderas", name: "Maderas FC" },
      away: { teamId: "team-halcones", name: "Halcones FC" },
      status: "scheduled",
      administrativeKind: null,
      score: null,
    },
  ],
};

/** The list and Match Center routes as the app declares them, without the signed-in shell. */
function renderApp(
  initialEntry: string,
  read: (id: string) => Response | Promise<Response> = detail,
  {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
    compact = false,
    scroll = false,
    authorizeBatch,
  }: {
    client?: QueryClient;
    scroll?: boolean;
    compact?: boolean;
    authorizeBatch?: (init?: RequestInit) => Response | Promise<Response>;
  } = {},
) {
  session.mockReturnValue({
    data: { actorId: scope.actorId },
    isPending: false,
    isRefetching: false,
    error: null,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      // Like fetch, never send a request already canceled during SDK header preparation.
      init?.signal?.throwIfAborted();
      if (String(input).endsWith("/players/me/next-encounter")) {
        return Response.json({ encounter: encounterView() });
      }
      const url = new URL(String(input), "https://web.test");
      if (url.pathname === "/api/v1/authorization/effective-access") {
        return readAccess(true);
      }
      if (url.pathname === "/api/v1/authorization/effective-access/batch") {
        return authorizeBatch?.(init) ?? fx.accessBatch(init);
      }
      const id = /encounters\/([^/]+)\/match-center$/.exec(String(input))?.[1];
      return id ? read(id) : Response.json(list);
    }),
  );
  const rootRoute = createRootRoute({
    component: scroll
      ? () => (
          <div id="app-main">
            <Outlet />
          </div>
        )
      : Outlet,
  });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/player",
    component: function PlayerHome() {
      const encounter = useMyNextEncounterQuery().data?.encounter;
      return encounter ? (
        <HomeHero compact={compact} slot={{ kind: "next-encounter", encounter }} />
      ) : null;
    },
  });
  const listRoute = (path: string, origin: EncounterListOrigin) => {
    const route = createRoute({
      getParentRoute: () => rootRoute,
      path,
      validateSearch: competitionEncountersSearchSchema,
      component: function ListPage() {
        const search = route.useSearch();
        const navigate = route.useNavigate();
        return (
          <CompetitionEncountersRoute
            competitionId="competition-1"
            filters={filtersFromSearch(search)}
            onFiltersChange={(next) => {
              void navigate({ replace: true, search: searchFromFilters(next) });
            }}
            organizationId="org-1"
            origin={origin}
            page={origin === "encounters" ? "competition.encounters" : "competitionPlayer.matches"}
          />
        );
      },
    });
    return route;
  };
  const encountersRoute = listRoute(
    "/orgs/$orgId/competitions/$competitionId/encounters",
    "encounters",
  );
  const matchesRoute = listRoute("/orgs/$orgId/competitions/$competitionId/matches", "matches");
  const playerRoute = listRoute("/player/competitions/$competitionId/matches", "player-matches");
  const encounterRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId",
    validateSearch: encounterDetailSearchSchema,
    preloadStaleTime: 0,
    loader: ({ params, preload }) => {
      if (preload) preloadMatchCenter(client, params);
    },
    component: function MatchCenter() {
      const { orgId, competitionId, encounterId } = encounterRoute.useParams();
      return (
        <EncounterRoute
          organizationId={orgId}
          competitionId={competitionId}
          encounterId={encounterId}
          listReturn={encounterListReturn(encounterRoute.useSearch())}
        />
      );
    },
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      homeRoute,
      encountersRoute,
      matchesRoute,
      playerRoute,
      encounterRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
    defaultPreload: "intent",
    defaultPreloadDelay: 0,
    ...(scroll ? appScrollRestoration : {}),
  });
  render(
    <QueryClientProvider client={client}>
      <SessionActorContext value={scope.actorId}>
        <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
          <RouterProvider router={router} />
        </I18nProvider>
      </SessionActorContext>
    </QueryClientProvider>,
    // Match client.tsx, including React's development render and subscription replay.
    { reactStrictMode: true },
  );
  return router;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Match Center return to its list", () => {
  it("starts detail at the top of the shell and restores the list on browser Back", async () => {
    vi.stubGlobal("scrollTo", vi.fn());
    const user = userEvent.setup();
    const router = renderApp("/orgs/org-1/competitions/competition-1/encounters", detail, {
      scroll: true,
    });
    const row = await screen.findByRole("link", { name: "Abrir Cuervos FC vs Maderas FC" });
    const shell = document.getElementById("app-main")!;
    shell.scrollTo = (options?: ScrollToOptions | number) => {
      if (typeof options === "object") shell.scrollTop = options.top ?? 0;
    };
    shell.scrollTop = 640;
    fireEvent.scroll(shell);
    await user.click(row);
    await screen.findByRole("navigation", { name: "Ruta del enfrentamiento" });
    expect(shell.scrollTop).toBe(0);
    router.history.back();
    await screen.findByRole("link", { name: "Abrir Cuervos FC vs Maderas FC" });
    expect(shell.scrollTop).toBe(640);
  });

  it.each([true, false])(
    "preloads the Home fixture once and returns to competition matches (compact %s)",
    async (compact) => {
      const user = userEvent.setup();
      const read = vi.fn(detail);
      const router = renderApp("/player", read, { compact });
      const link = await screen.findByRole("link", { name: compact ? /vs/ : "Ver enfrentamiento" });
      expect(read).not.toHaveBeenCalled();
      await user.hover(link);
      await waitFor(() => expect(read).toHaveBeenCalledWith("encounter-1"));
      await user.click(link);
      const breadcrumb = await screen.findByRole("navigation", { name: "Ruta del enfrentamiento" });
      expect(router.state.location.href).toBe(
        "/orgs/org-1/competitions/competition-1/encounters/encounter-1?from=player-matches",
      );
      await screen.findByRole("button", { name: "Proponer selección" });
      expect(read).toHaveBeenCalledTimes(1);
      await user.click(within(breadcrumb).getByRole("link", { name: "Partidos" }));
      await screen.findByRole("link", { name: "Abrir Halcones FC vs Cuervos FC" });
      expect(router.state.location.href).toBe("/player/competitions/competition-1/matches");
    },
  );

  it.each(["focus", "hover"])(
    "preloads the hovered or focused row once on %s and shows only the names until detail arrives",
    async (intent) => {
      const user = userEvent.setup();
      const pending = pendingResponse();
      const read = vi.fn(() => pending.promise);
      renderApp("/player/competitions/competition-1/matches", read);
      const link = await screen.findByRole("link", { name: "Abrir Cuervos FC vs Maderas FC" });
      expect(read).not.toHaveBeenCalled();
      if (intent === "focus") fireEvent.focus(link);
      else await user.hover(link);
      await waitFor(() => expect(read).toHaveBeenCalledWith("encounter-1"));
      await user.click(link);
      await screen.findByRole("navigation", { name: "Ruta del enfrentamiento" });
      expect(screen.getByText("Cuervos FC vs Maderas FC")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Proponer selección" })).toBeNull();
      expect(screen.queryByText(/Partido EA m-1/)).toBeNull();
      expect(screen.queryByText("2–1")).toBeNull();
      pending.resolve(detail("encounter-1"));
      await screen.findByRole("button", { name: "Proponer selección" });
      expect(read).toHaveBeenCalledTimes(1);
    },
  );

  it("withholds a completed preload until access is checked after navigation", async () => {
    const client = new QueryClient();
    const read = vi.fn(detail);
    const pending = pendingResponse();
    const authorizeBatch = vi.fn((_init?: RequestInit) => pending.promise);
    renderApp("/player/competitions/competition-1/matches", read, { client, authorizeBatch });
    const link = await screen.findByRole("link", { name: "Abrir Cuervos FC vs Maderas FC" });
    fireEvent.focus(link);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(authorizeBatch).not.toHaveBeenCalled();
    fireEvent.click(link);
    await screen.findByRole("navigation", { name: "Ruta del enfrentamiento" });
    await waitFor(() => expect(authorizeBatch).toHaveBeenCalled());
    const init = authorizeBatch.mock.calls[0]![0];
    const { organizationId, competitionId, encounterId } = scope;
    const encounter = { organizationId, competitionId, encounterId };
    expect(JSON.parse(String(init?.body))).toEqual({
      requests: [
        {
          scope: encounter,
          permissions: ["encounters.read", "encounters.official-selection.propose"],
        },
        {
          scope: { ...encounter, teamId: "team-home" },
          permissions: ["encounters.official-selection.propose"],
        },
      ],
    });
    expect(screen.queryByText(/Partido EA m-1/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Proponer selección" })).toBeNull();
    pending.resolve(fx.accessBatch(init, (permission) => permission !== "encounters.read"));
    await screen.findByText("Sin acceso a este enfrentamiento");
    expect(screen.queryByText("Cuervos FC vs Maderas FC")).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each(["encounter", "team"])(
    "drops preloaded evidence after losing %s proposal access while retaining read",
    async (lost) => {
      const client = new QueryClient();
      const pending = pendingResponse();
      const read = vi.fn<(id: string) => Response | Promise<Response>>((id) =>
        Response.json({
          ...matchCenter(id),
          teamSelections: {
            home: { status: "ready", data: pendingSelection(["open_dispute"]) },
            away: { status: "not_applicable" },
          },
        }),
      );
      renderApp("/player/competitions/competition-1/matches", read, {
        client,
        authorizeBatch: (init) =>
          fx.accessBatch(
            init,
            (permission, grant) =>
              permission !== "encounters.official-selection.propose" ||
              (lost === "team" ? grant.teamId !== "team-home" : grant.teamId !== undefined),
          ),
      });
      const link = await screen.findByRole("link", { name: "Abrir Cuervos FC vs Maderas FC" });
      fireEvent.focus(link);
      await waitFor(() =>
        expect(
          client.getQueryState([...queryKeys.encounters.matchCenter(scope), "intent"])?.status,
        ).toBe("success"),
      );
      read.mockImplementation(() => pending.promise);
      fireEvent.click(link);
      await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
      expect(screen.queryByText(/Partido EA m-1/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Abrir disputa" })).toBeNull();
      pending.resolve(
        Response.json({
          ...matchCenter("encounter-1"),
          access: { homeCanPropose: false, awayCanPropose: false, canApproveResults: false },
          candidates: { status: "forbidden" },
          teamSelections: {
            home: { status: "not_applicable" },
            away: { status: "not_applicable" },
          },
        }),
      );
      const restricted = await screen.findByRole("button", {
        name: /Partidos EA.*Acceso restringido/,
      });
      await userEvent.setup().click(restricted);
      expect(screen.getByText(/Solo los equipos del enfrentamiento/)).toBeTruthy();
      expect(screen.queryByText(/Partido EA m-1/)).toBeNull();
      expect(read).toHaveBeenCalledTimes(2);
    },
  );

  it("uses a just-completed preload once and skips a missing session or a different actor", async () => {
    const user = userEvent.setup();
    const client = new QueryClient();
    const read = vi.fn(detail);
    const router = renderApp("/orgs/org-1/competitions/competition-1/encounters", read, { client });
    const link = await screen.findByRole("link", { name: "Abrir Cuervos FC vs Maderas FC" });
    const params = { orgId: "org-1", competitionId: "competition-1", encounterId: "encounter-1" };
    const valid = session();
    session.mockReturnValue(null);
    preloadMatchCenter(client, params);
    session.mockReturnValue({ ...valid, data: { actorId: "actor-2" } });
    preloadMatchCenter(client, params);
    session.mockReturnValue(valid);
    preloadMatchCenter(client, { ...params, encounterId: "elsewhere" });
    expect(read).not.toHaveBeenCalled();
    await user.hover(link);
    await waitFor(() =>
      expect(
        client.getQueryState([...queryKeys.encounters.matchCenter(scope), "intent"])?.status,
      ).toBe("success"),
    );
    await user.click(link);
    await screen.findByRole("button", { name: "Proponer selección" });
    expect(read).toHaveBeenCalledTimes(1);

    router.history.back();
    await screen.findByRole("link", { name: "Abrir Cuervos FC vs Maderas FC" });
    read.mockImplementation(() =>
      Response.json({ code: "authorization.forbidden" }, { status: 403 }),
    );
    router.history.forward();
    await screen.findByText("Sin acceso a este enfrentamiento");
    expect(read).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Proponer selección" })).toBeNull();
    expect(screen.queryByText(/Partido EA m-1/)).toBeNull();
  });

  it("rechecks an expired preload without showing its previously authorized detail", async () => {
    const client = new QueryClient();
    const read = vi.fn<(id: string) => Response | Promise<Response>>(detail);
    renderApp("/orgs/org-1/competitions/competition-1/matches", read, { client });
    const link = await screen.findByRole("link", { name: "Abrir Cuervos FC vs Maderas FC" });
    const key = [...queryKeys.encounters.matchCenter(scope), "intent"];
    fireEvent.focus(link);
    await waitFor(() => expect(client.getQueryState(key)?.status).toBe("success"));
    client.setQueryData(key, client.getQueryData(key), { updatedAt: 1 });
    const pending = pendingResponse();
    read.mockImplementation(() => pending.promise);
    fireEvent.click(link);
    await screen.findByRole("navigation", { name: "Ruta del enfrentamiento" });
    expect(read).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Proponer selección" })).toBeNull();
    expect(screen.queryByText(/Partido EA m-1/)).toBeNull();

    pending.resolve(Response.json({ code: "authorization.forbidden" }, { status: 403 }));
    await screen.findByText("Sin acceso a este enfrentamiento");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("isolates cached list and fixture headers across actor, organization, competition and encounter", () => {
    const client = new QueryClient();
    client.setQueryData(
      queryKeys.encounters.competitionForActor("org-1", "competition-1", scope.actorId),
      list,
    );
    expect(cachedEncounterHeader(client, scope)).toEqual({
      home: "Cuervos FC",
      away: "Maderas FC",
    });
    for (const key of Object.keys(scope))
      expect(cachedEncounterHeader(client, { ...scope, [key]: "elsewhere" })).toBeUndefined();
    client.setQueryData(
      queryKeys.scheduling.currentFixtureForActor("org-1", "competition-1", scope.actorId),
      leagueFixture,
    );
    const match = leagueFixture.fixture!.stages[0]!.rounds[0]!.encounters[0]!;
    expect(cachedEncounterHeader(client, { ...scope, encounterId: match.id })).toBeDefined();
    expect(
      cachedEncounterHeader(client, { ...scope, actorId: "actor-2", encounterId: match.id }),
    ).toBeUndefined();
  });

  it("returns to personal matches with the same round, filters and opaque cursor", async () => {
    const user = userEvent.setup();
    const path = "/player/competitions/competition-1/matches";
    const router = renderApp(
      path +
        "?status=scheduled&team=team-cuervos&round=plan-1%3Astage%3A1%3Around%3A2&cursor=next%2Bpage%3D",
    );
    await user.click(await screen.findByRole("link", { name: "Abrir Halcones FC vs Cuervos FC" }));
    const nav = await screen.findByRole("navigation", { name: "Ruta del enfrentamiento" });
    await user.click(within(nav).getByRole("link", { name: "Partidos" }));
    await screen.findByRole("link", { name: "Abrir Halcones FC vs Cuervos FC" });
    expect(router.state.location.pathname).toBe(path);
    expect(router.state.location.search).toEqual({
      status: "scheduled",
      team: "team-cuervos",
      round: "plan-1:stage:1:round:2",
      cursor: "next+page=",
    });
  });

  it("goes back from an Encounter to «Partidos» with the filters it was opened with", async () => {
    const user = userEvent.setup();
    const router = renderApp(
      "/orgs/org-1/competitions/competition-1/matches?status=scheduled&team=team-cuervos",
    );

    await user.click(await screen.findByRole("link", { name: "Abrir Halcones FC vs Cuervos FC" }));
    const breadcrumb = await screen.findByRole("navigation", { name: "Ruta del enfrentamiento" });
    expect(router.state.location.pathname).toBe(
      "/orgs/org-1/competitions/competition-1/encounters/encounter-2",
    );

    await user.click(within(breadcrumb).getByRole("link", { name: "Partidos" }));

    await screen.findByRole("link", { name: "Abrir Halcones FC vs Cuervos FC" });
    expect(router.state.location.pathname).toBe("/orgs/org-1/competitions/competition-1/matches");
    expect(router.state.location.search).toEqual({ status: "scheduled", team: "team-cuervos" });
    expect(screen.getByRole("radio", { name: /Programados/ })).toBeChecked();
    expect(screen.getByRole("heading", { name: "Partidos" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir Maderas FC vs Halcones FC" })).toBeNull();
  });

  it("goes back to the staff list without filters after a direct visit or an unknown origin", async () => {
    renderApp(
      "/orgs/org-1/competitions/competition-1/encounters/encounter-1?from=https%3A%2F%2Fevil.test&status=official",
    );

    const breadcrumb = await screen.findByRole("navigation", { name: "Ruta del enfrentamiento" });
    expect(within(breadcrumb).getByRole("link", { name: "Enfrentamientos" })).toHaveAttribute(
      "href",
      "/orgs/org-1/competitions/competition-1/encounters",
    );
  });

  it("goes Back from a dispute's Match Center to its focused case, ordering and filters", async () => {
    const disputes: ListCompetitionDisputesResponse = {
      competition: list.competition,
      disputes: [
        {
          encounterId: "encounter-2",
          status: "organizer_review",
          home: { teamId: "team-halcones", name: "Halcones FC" },
          away: { teamId: "team-cuervos", name: "Cuervos FC" },
          scheduledStartAt: "2026-10-26T16:00:00.000Z",
          since: "2026-10-27T02:00:00.000Z",
          dispute: null,
        },
        {
          encounterId: "encounter-4",
          status: "organizer_review",
          home: { teamId: "team-maderas", name: "Maderas FC" },
          away: { teamId: "team-cuervos", name: "Cuervos FC" },
          scheduledStartAt: "2026-10-26T17:00:00.000Z",
          since: "2026-10-27T02:30:00.000Z",
          dispute: null,
        },
        {
          encounterId: "encounter-3",
          status: "disputed",
          home: { teamId: "team-maderas", name: "Maderas FC" },
          away: { teamId: "team-halcones", name: "Halcones FC" },
          scheduledStartAt: "2026-10-26T18:00:00.000Z",
          since: "2026-10-27T03:00:00.000Z",
          dispute: null,
        },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        Response.json(String(input).includes("/disputes") ? disputes : list),
      ),
    );
    const rootRoute = createRootRoute({ component: Outlet });
    const disputesRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/disputes",
      validateSearch: competitionDisputesSearchSchema,
      component: function DisputesPage() {
        const search = disputesRoute.useSearch();
        const navigate = disputesRoute.useNavigate();
        return (
          <CompetitionDisputesRoute
            competitionId="competition-1"
            filters={disputeFiltersFromSearch(search)}
            onFiltersChange={(next) => {
              void navigate({ replace: true, search: disputeSearchFromFilters(next) });
            }}
            organizationId="org-1"
          />
        );
      },
    });
    const encounterRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId",
      component: () => <h1>Centro del partido</h1>,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([disputesRoute, encounterRoute]),
      history: createMemoryHistory({
        initialEntries: ["/orgs/org-1/competitions/competition-1/disputes?status=organizer_review"],
      }),
    });
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
          <RouterProvider router={router} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Más antiguos primero" }));
    await screen.findByRole("link", { name: "Abrir revisión de Maderas FC vs Cuervos FC" });
    await user.click(screen.getByRole("button", { name: "Caso siguiente" }));
    expect(
      screen.queryByRole("link", { name: "Abrir revisión de Maderas FC vs Halcones FC" }),
    ).toBeNull();
    await user.click(
      await screen.findByRole("link", {
        name: "Abrir revisión de Halcones FC vs Cuervos FC",
      }),
    );
    await screen.findByRole("heading", { name: "Centro del partido" });

    router.history.back();

    await screen.findByRole("link", { name: "Abrir revisión de Halcones FC vs Cuervos FC" });
    expect(router.state.location.search).toEqual({
      status: "organizer_review",
      order: "newest",
      focus: "encounter-2",
    });
    expect(screen.getByRole("radio", { name: /En revisión/, checked: true })).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Abrir revisión de Maderas FC vs Halcones FC" }),
    ).toBeNull();
  });
});
