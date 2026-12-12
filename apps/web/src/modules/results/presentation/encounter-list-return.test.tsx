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
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  ListCompetitionDisputesResponse,
  ListCompetitionEncountersResponse,
} from "@futrob/api-contracts";
import { HomeHero } from "@/modules/player-home/presentation/home-hero.tsx";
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
import { EncounterPageView } from "./encounter-page.tsx";
import { encounterView } from "./encounter-page.fixtures.ts";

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
function renderApp(initialEntry: string, compact = false) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(list)),
  );
  const rootRoute = createRootRoute({ component: Outlet });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/player",
    component: () => (
      <HomeHero compact={compact} slot={{ kind: "next-encounter", encounter: encounterView() }} />
    ),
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
  const playerMatchesRoute = listRoute(
    "/player/competitions/$competitionId/matches",
    "player-matches",
  );
  const encounterRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId",
    validateSearch: encounterDetailSearchSchema,
    component: function MatchCenter() {
      const search = encounterRoute.useSearch();
      return (
        <EncounterPageView
          candidates={{ kind: "loading" }}
          competitionId="competition-1"
          encounter={{
            kind: "ready",
            view: encounterView({
              competition: { ...encounterView().competition, id: "competition-1" },
            }),
          }}
          listReturn={encounterListReturn(search)}
          organizationId="org-1"
        />
      );
    },
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      homeRoute,
      encountersRoute,
      matchesRoute,
      playerMatchesRoute,
      encounterRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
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
  return router;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Match Center return to its list", () => {
  it.each([true, false])(
    "returns from the Home fixture to competition matches (compact %s)",
    async (compact) => {
      const user = userEvent.setup();
      const router = renderApp("/player", compact);
      await user.click(
        await screen.findByRole("link", { name: compact ? /vs/ : "Ver enfrentamiento" }),
      );
      const breadcrumb = await screen.findByRole("navigation", { name: "Ruta del enfrentamiento" });
      expect(router.state.location.href).toBe(
        "/orgs/org-1/competitions/competition-1/encounters/encounter-1?from=player-matches",
      );
      await user.click(within(breadcrumb).getByRole("link", { name: "Partidos" }));
      await screen.findByRole("link", { name: "Abrir Halcones FC vs Cuervos FC" });
      expect(router.state.location.href).toBe("/player/competitions/competition-1/matches");
    },
  );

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

  it("goes Back from a dispute's Match Center to the disputes queue with its filters", async () => {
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

    expect(
      screen.queryByRole("link", { name: "Revisar la disputa de Maderas FC vs Halcones FC" }),
    ).toBeNull();
    await user.click(
      await screen.findByRole("link", {
        name: "Revisar la disputa de Halcones FC vs Cuervos FC",
      }),
    );
    await screen.findByRole("heading", { name: "Centro del partido" });

    router.history.back();

    await screen.findByRole("link", { name: "Revisar la disputa de Halcones FC vs Cuervos FC" });
    expect(router.state.location.search).toEqual({ status: "organizer_review" });
    expect(
      screen.getByRole("button", { name: "Quitar filtro Estado: Revisión del organizador" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Revisar la disputa de Maderas FC vs Halcones FC" }),
    ).toBeNull();
  });
});
