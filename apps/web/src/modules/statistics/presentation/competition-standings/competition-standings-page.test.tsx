// @vitest-environment jsdom

import type { ReactNode } from "react";
import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CompetitionStandingsRoute } from "./competition-standings-page.tsx";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, render: _r, ...props }: { children?: ReactNode; render?: unknown }) => (
    <a {...props}>{children}</a>
  ),
}));

const base = "/api/v1/organizations/org-1";
const row = (position: number, teamId: string, points: number, goalDifference: number) => ({
  position,
  teamId,
  played: 2,
  wins: 1,
  draws: 1,
  losses: 0,
  goalsFor: 4,
  goalsAgainst: 4 - goalDifference,
  goalDifference,
  points,
  form: ["draw", "win"],
});
const snapshot = {
  competitionId: "competition-1",
  organizationId: "org-1",
  formulaVersion: "points-gd-gf-v1",
  rows: [row(1, "t2", 4, 3), row(2, "t1", 2, -2)],
  sourceRevisionMax: 2,
  updatedAt: "2026-10-12T01:00:00.000Z",
  playoffSpots: null,
  swiss: null,
};

const managedTeam = ([id, name]: readonly [string, string]) => ({
  team: { id, organizationId: "org-1", name, createdAt: "2026-01-01T00:00:00.000Z" },
  entry: {
    id: `entry-${id}`,
    organizationId: "org-1",
    competitionId: "competition-1",
    teamId: id,
    status: "approved",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  roster: { state: "open", memberCount: 0, maxSize: 11, lockedAt: null },
  externalClub: null,
});
const teamsPage = (...teams: Array<readonly [string, string]>) =>
  Response.json({ items: teams.map(managedTeam), nextCursor: null });

type Routes = {
  access?: () => Response;
  standings?: () => Response;
  teams?: () => Response;
};

const allow =
  (allowed: boolean, encounters = allowed) =>
  () =>
    Response.json({
      actorId: "a",
      scope: { organizationId: "org-1", competitionId: "competition-1" },
      roles: [],
      permissions: [
        { permission: "statistics.read", allowed, decidedAt: "competition" },
        { permission: "competitions.read", allowed: encounters, decidedAt: "competition" },
      ],
    });
// Serves each response in turn, repeating the last.
const sequence =
  (...responses: Array<() => Response>) =>
  () =>
    (responses.length > 1 ? responses.shift()! : responses[0]!)();
// Standings retry a transient failure twice, so one failed refresh consumes three responses.
const transient = (...rest: Array<() => Response>) => [
  fail(500, "api.unexpected"),
  fail(500, "api.unexpected"),
  fail(500, "api.unexpected"),
  ...rest,
];
const fail = (status: number, code: string) => () =>
  Response.json({ code, messageKey: `errors.${code}` }, { status });

function serve(routes: Routes) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), "https://web.test").pathname;
    if (path === "/api/v1/authorization/effective-access") return (routes.access ?? allow(true))();
    if (path === `${base}/competitions/competition-1/standings`)
      return (routes.standings ?? (() => Response.json({ standings: snapshot })))();
    if (path === `${base}/competitions/competition-1/team-management`)
      return (routes.teams ?? (() => teamsPage(["t1", "Cuervos FC"], ["t2", "Maderas FC"])))();
    // Organization-wide team read needs teams.read, which competition staff do not hold.
    if (path === `${base}/teams`) return fail(403, "teams.read_forbidden")();
    return fail(404, "api.not_found")();
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function renderRoute(locale: "es" | "en" = "es", client?: QueryClient) {
  const queryClient = client ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale={locale}>
        <CompetitionStandingsRoute competitionId="competition-1" organizationId="org-1" />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return Object.assign(queryClient, { unmount: view.unmount });
}

afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// The same team can also appear in the leader banner and below the table.
async function findMaderasInTable() {
  return within(await screen.findByRole("table")).findByText("Maderas FC");
}

describe("Competition standings page", () => {
  it("waits for connectivity without treating the first paused read as empty or unauthorized", async () => {
    const wasOnline = onlineManager.isOnline();
    const requests = serve({});
    try {
      onlineManager.setOnline(false);
      renderRoute();
      expect(
        screen.getByText("La clasificación se cargará cuando vuelvas a tener conexión."),
      ).toBeVisible();
      expect(requests).not.toHaveBeenCalled();
      expect(screen.queryByText("Aún no hay clasificación oficial")).toBeNull();
      act(() => onlineManager.setOnline(true));
      expect(await findMaderasInTable()).toBeVisible();
    } finally {
      onlineManager.setOnline(wasOnline);
    }
  });
  it("updates the open table after another device confirms, and stops polling on refusal", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const standings = vi.fn(
      sequence(
        () => Response.json({ standings: snapshot }),
        () =>
          Response.json({
            standings: { ...snapshot, rows: [row(1, "t1", 5, -1), row(2, "t2", 4, 2)] },
          }),
        fail(403, "statistics.read_forbidden"),
      ),
    );
    serve({ standings });
    renderRoute();
    expect(await screen.findByText("4 pts")).toBeTruthy();

    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(standings).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("5 pts")).toBeTruthy();
    const leader = within(screen.getByRole("table")).getAllByRole("row")[1]!;
    expect(within(leader).getByText("Cuervos FC")).toBeTruthy();

    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(await screen.findByText("No tienes acceso a la clasificación")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(standings).toHaveBeenCalledTimes(3);
  });

  it("pauses when hidden and checks for the first approval on return, even inside the cache lifetime", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const standings = vi.fn(
      sequence(
        () => Response.json({ standings: null }),
        () => Response.json({ standings: snapshot }),
      ),
    );
    serve({ standings });
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
    const route = renderRoute("es", client);
    expect(await screen.findByText("Aún no hay clasificación oficial")).toBeTruthy();
    focusManager.setFocused(false);
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(standings).toHaveBeenCalledTimes(1);
    await act(async () => focusManager.setFocused(true));
    expect(standings).toHaveBeenCalledTimes(2);
    expect(await findMaderasInTable()).toBeTruthy();

    route.unmount();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(standings).toHaveBeenCalledTimes(2);
  });

  it("shows the official table in server order with resolved team names, full stats and KPIs", async () => {
    serve({});
    renderRoute();

    expect(await findMaderasInTable()).toBeTruthy();
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("Maderas FC")).toBeTruthy();
    expect(within(rows[0]!).getByText("+3")).toBeTruthy();
    expect(within(rows[1]!).getByText("Cuervos FC")).toBeTruthy();
    expect(within(rows[1]!).getByText("-2")).toBeTruthy();
    expect(screen.getByText("Oficial")).toBeTruthy();
    expect(screen.getByText("Desempate: Puntos → DG → GF")).toBeTruthy();
    expect(screen.getByTitle("Fórmula points-gd-gf-v1")).toBeTruthy();
    expect(screen.getByTitle("Ganados")).toBeTruthy();
    expect(screen.getByTitle("Goles a favor")).toBeTruthy();
    expect(screen.getByText("4 pts")).toBeTruthy();
    expect(screen.getByText("Mejor ataque")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver enfrentamientos" })).toBeTruthy();
  });

  it("explains a tied lead and reveals each team's secondary figures on demand", async () => {
    serve({
      standings: () =>
        Response.json({
          standings: { ...snapshot, rows: [row(1, "t2", 4, 3), row(2, "t1", 4, 1)] },
        }),
    });
    renderRoute();
    const toggle = await screen.findByRole("button", { name: "Estadísticas de Maderas FC" });
    expect(screen.getByText("La diferencia de goles decide el primer puesto.")).toBeTruthy();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Goles a favor")).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.queryByText("Goles a favor")).toBeNull();
  });

  it("hides the header Encounters action when the actor cannot read encounters", async () => {
    serve({ access: allow(true, false) });
    renderRoute();

    expect(await findMaderasInTable()).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Ver enfrentamientos" })).toBeNull();
  });

  it("shows active sanction point deductions beside the team name", async () => {
    serve({
      standings: () =>
        Response.json({
          standings: {
            ...snapshot,
            rows: [{ ...row(1, "t2", 1, 3), pointsDeducted: 3 }, row(2, "t1", 0, -2)],
          },
        }),
    });
    renderRoute();

    expect(await screen.findByText("−3 pts")).toBeTruthy();
    expect(screen.getByTitle("Sanción activa: 3 puntos descontados")).toBeTruthy();
  });

  it("names the rows for competition staff who cannot read the organization teams", async () => {
    const fetch = serve({});
    renderRoute();

    expect(await findMaderasInTable()).toBeTruthy();
    expect(screen.getByText("Cuervos FC")).toBeTruthy();
    expect(screen.queryByText(/No pudimos cargar los nombres/)).toBeNull();
    expect(screen.queryByText("Equipo sin nombre disponible")).toBeNull();
    const paths = fetch.mock.calls.map(([u]) => new URL(String(u), "https://web.test").pathname);
    expect(paths).not.toContain(`${base}/teams`);
  });

  it("reads every page of the competition teams", async () => {
    const pages = [
      () => Response.json({ items: [managedTeam(["t1", "Cuervos FC"])], nextCursor: "page-2" }),
      () => Response.json({ items: [managedTeam(["t2", "Maderas FC"])], nextCursor: null }),
    ];
    serve({ teams: () => pages.shift()!() });
    renderRoute();

    expect(await findMaderasInTable()).toBeTruthy();
    expect(screen.getByText("Cuervos FC")).toBeTruthy();
  });

  it("reads each team's form oldest first, with a name for every result", async () => {
    serve({});
    renderRoute();
    await screen.findByRole("button", { name: "Estadísticas de Maderas FC" });
    const leader = screen.getAllByRole("row")[1]!;
    expect(
      within(leader).getAllByText("Últimos 5 partidos, el más reciente al final:").length,
    ).toBe(2);
    expect(within(leader).getAllByText(/^Empate/).length).toBe(2);
    expect(within(leader).getAllByText("Victoria").length).toBe(2);
    expect(screen.queryByText(/pasan? al playoff/)).toBeNull();
  });

  it("marks the playoff cut only when the table has teams on both sides of it", async () => {
    serve({ standings: () => Response.json({ standings: { ...snapshot, playoffSpots: 1 } }) });
    renderRoute();
    expect(await screen.findByText("El primero pasa al playoff")).toBeTruthy();
  });

  it("draws no cut when every team reaches the playoffs", async () => {
    serve({ standings: () => Response.json({ standings: { ...snapshot, playoffSpots: 2 } }) });
    renderRoute();
    await screen.findByRole("button", { name: "Estadísticas de Maderas FC" });
    expect(screen.queryByText(/pasan? al playoff/)).toBeNull();
  });

  it("shows each group as its own table with its own cut (#359)", async () => {
    const group = (groupId: string, label: string, rows: ReturnType<typeof row>[]) => ({
      stageId: "stage-groups",
      stageKind: "groups",
      stageOrder: 1,
      groupId,
      groupLabel: label,
      qualifyingSpots: 1,
      rows,
    });
    serve({
      standings: () =>
        Response.json({
          standings: {
            ...snapshot,
            formulaVersion: "points-gd-gf-v1",
            tables: [
              group("g1", "A", [row(1, "t2", 4, 3), row(2, "t3", 1, -3)]),
              group("g2", "B", [row(1, "t1", 2, -2), row(2, "t4", 1, -4)]),
            ],
          },
        }),
    });
    renderRoute();

    expect(await screen.findByRole("heading", { name: "Grupo A" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Grupo B" })).toBeTruthy();
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.getAllByText("El primero clasifica a la siguiente fase")).toHaveLength(2);
    expect(screen.queryByText("Líder")).toBeNull();
  });

  it("speaks English", async () => {
    serve({});
    renderRoute("en");
    expect(await screen.findByText("Tiebreaker: Points → GD → GF")).toBeTruthy();
    expect(screen.getByTitle("Formula points-gd-gf-v1")).toBeTruthy();
    expect(screen.getAllByText("GD").length).toBeGreaterThan(0);
    expect(screen.getByText("Best attack")).toBeTruthy();
  });

  it("explains no approved results instead of an error or empty table", async () => {
    serve({ standings: () => Response.json({ standings: null }) });
    renderRoute();
    expect(await screen.findByText("Aún no hay clasificación oficial")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("points an empty table to Encounters, where results get approved", async () => {
    serve({ standings: () => Response.json({ standings: null }) });
    renderRoute();
    const action = await screen.findByRole("link", { name: "Ver enfrentamientos" });
    expect(action.getAttribute("to")).toBe("/orgs/$orgId/competitions/$competitionId/encounters");
  });

  it("offers no Encounters action to an actor who cannot read them", async () => {
    serve({ access: allow(true, false), standings: () => Response.json({ standings: null }) });
    renderRoute();
    expect(await screen.findByText("Aún no hay clasificación oficial")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("speaks English in the empty state action", async () => {
    serve({ standings: () => Response.json({ standings: null }) });
    renderRoute("en");
    expect(await screen.findByRole("link", { name: "View encounters" })).toBeTruthy();
  });

  it.each([
    ["a null snapshot", { standings: null }],
    ["a snapshot with zero rows", { standings: { ...snapshot, rows: [] } }],
  ])(
    "keeps the last empty result across a refresh failure for %s and retries",
    async (_name, empty) => {
      serve({
        standings: sequence(() => Response.json(empty), ...transient(() => Response.json(empty))),
      });
      const queryClient = renderRoute();
      expect(await screen.findByText("Aún no hay clasificación oficial")).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();

      await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
      expect(await screen.findByText(/No pudimos actualizar la clasificación/)).toBeTruthy();
      expect(screen.getByText("Aún no hay clasificación oficial")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      expect(screen.getByText("Aún no hay clasificación oficial")).toBeTruthy();
    },
  );

  it("shows a newly approved table when retrying a failed refresh of an empty result", async () => {
    serve({
      standings: sequence(
        () => Response.json({ standings: null }),
        ...transient(() => Response.json({ standings: snapshot })),
      ),
    });
    const queryClient = renderRoute();
    expect(await screen.findByText("Aún no hay clasificación oficial")).toBeTruthy();
    await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await findMaderasInTable()).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("lets a refusal win over a cached empty result after a failed refresh", async () => {
    serve({
      standings: sequence(
        () => Response.json({ standings: null }),
        fail(403, "refused"),
        ...transient(() => Response.json({ standings: null })),
      ),
    });
    const queryClient = renderRoute();
    expect(await screen.findByText("Aún no hay clasificación oficial")).toBeTruthy();
    await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
    expect(await screen.findByText("No tienes acceso a la clasificación")).toBeTruthy();
    await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
    expect(screen.getByText("No tienes acceso a la clasificación")).toBeTruthy();
    expect(screen.queryByText("Aún no hay clasificación oficial")).toBeNull();
  });

  it("adds Buchholz, byes, the withdrawn mark and the round to a Swiss table", async () => {
    serve({
      standings: () =>
        Response.json({
          standings: {
            ...snapshot,
            formulaVersion: "swiss-points-buchholz-gd-gf-v1",
            rows: [
              { ...row(1, "t2", 6, 3), swiss: { buchholz: 11, byes: 1, withdrawn: false } },
              { ...row(2, "t1", 2, -2), swiss: { buchholz: 4, byes: 0, withdrawn: true } },
            ],
            swiss: { roundsTotal: 4, roundsCompleted: 1, currentRound: 2, isFinal: false },
          },
        }),
    });
    renderRoute();

    expect(await screen.findByText("Ronda 2 de 4")).toBeTruthy();
    expect(screen.getByTitle("Buchholz: suma de los puntos de los rivales").textContent).toBe(
      "Buch.",
    );
    expect(screen.getByText("11")).toBeTruthy();
    expect(screen.getByText("1 descanso")).toBeTruthy();
    expect(screen.getByText("Retirado")).toBeTruthy();
    expect(screen.getByText(/Empates: primero Buchholz/)).toBeTruthy();
    expect(screen.queryByText("Clasificación final")).toBeNull();
  });

  it("calls a settled Swiss table final and leaves other formats untouched", async () => {
    serve({
      standings: () =>
        Response.json({
          standings: {
            ...snapshot,
            formulaVersion: "swiss-points-buchholz-gd-gf-v1",
            rows: [{ ...row(1, "t2", 6, 3), swiss: { buchholz: 11, byes: 0, withdrawn: false } }],
            swiss: { roundsTotal: 4, roundsCompleted: 4, currentRound: null, isFinal: true },
          },
        }),
    });
    renderRoute();

    expect(await screen.findByText("Clasificación final")).toBeTruthy();
    expect(screen.queryByText(/Ronda \d/)).toBeNull();
  });

  it("keeps the table of other formats free of Swiss columns", async () => {
    serve({ standings: () => Response.json({ standings: snapshot }) });
    renderRoute();

    expect(await screen.findByText("Desempate: Puntos → DG → GF")).toBeTruthy();
    expect(screen.queryByText("Buch.")).toBeNull();
    expect(screen.queryByText(/Empates: primero Buchholz/)).toBeNull();
  });

  it("reports a load failure with retry, distinct from empty", async () => {
    serve({ standings: fail(500, "api.unexpected") });
    renderRoute();
    // The query retries a transient failure twice (1s + 2s backoff) before reporting it.
    expect(
      await screen.findByText("No pudimos cargar la clasificación.", {}, { timeout: 6000 }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
    expect(screen.queryByText("Aún no hay clasificación oficial")).toBeNull();
  });

  it("shows permission denial without requesting standings", async () => {
    const fetch = serve({ access: allow(false) });
    renderRoute();
    expect(await screen.findByText("No tienes acceso a la clasificación")).toBeTruthy();
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith("/standings"))).toBe(false);
  });

  it("treats a server 403 as permission, not failure", async () => {
    serve({ standings: fail(403, "statistics.read_forbidden") });
    renderRoute();
    expect(await screen.findByText("No tienes acceso a la clasificación")).toBeTruthy();
  });

  it("keeps the figures when team names fail to load", async () => {
    serve({ teams: fail(500, "api.unexpected") });
    renderRoute();
    expect(await screen.findByText(/No pudimos cargar los nombres/)).toBeTruthy();
    expect(screen.getAllByText("Equipo sin nombre disponible")).toHaveLength(2);
    expect(screen.getByRole("table")).toBeTruthy();
  });

  it("drops cached standings when a refetch is refused with 403, and recovers", async () => {
    serve({
      standings: sequence(
        () => Response.json({ standings: snapshot }),
        fail(403, "statistics.read_forbidden"),
        () => Response.json({ standings: snapshot }),
      ),
    });
    const queryClient = renderRoute();
    expect(await findMaderasInTable()).toBeTruthy();

    await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
    expect(await screen.findByText("No tienes acceso a la clasificación")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Maderas FC")).toBeNull();

    await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
    expect(await findMaderasInTable()).toBeTruthy();
  });

  it("drops cached standings when a refetch returns 401", async () => {
    serve({
      standings: sequence(
        () => Response.json({ standings: snapshot }),
        fail(401, "auth.unauthenticated"),
      ),
    });
    const queryClient = renderRoute();
    expect(await findMaderasInTable()).toBeTruthy();

    await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
    expect(
      await screen.findByText("No pudimos comprobar tu acceso a la clasificación."),
    ).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("keeps cached standings across a refresh failure and says the refresh failed", async () => {
    serve({
      standings: sequence(
        () => Response.json({ standings: snapshot }),
        ...transient(() => Response.json({ standings: snapshot })),
      ),
    });
    const queryClient = renderRoute();
    expect(await findMaderasInTable()).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();

    await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
    expect(within(screen.getByRole("table")).getByText("Maderas FC")).toBeTruthy();
    expect(screen.queryByText("No tienes acceso a la clasificación")).toBeNull();
    expect(await screen.findByText(/No pudimos actualizar la clasificación/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(within(screen.getByRole("table")).getByText("Maderas FC")).toBeTruthy();
  });

  it.each([
    [403, "No tienes acceso a la clasificación"],
    [401, "No pudimos comprobar tu acceso a la clasificación."],
  ])(
    "keeps hiding standings after a %s refusal followed by a transient error, until a fresh success",
    async (status, message) => {
      serve({
        standings: sequence(
          () => Response.json({ standings: snapshot }),
          fail(status, "refused"),
          ...transient(() => Response.json({ standings: snapshot })),
        ),
      });
      const queryClient = renderRoute();
      expect(
        await screen.findByRole("button", { name: "Estadísticas de Maderas FC" }),
      ).toBeTruthy();

      await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
      expect(await screen.findByText(message)).toBeTruthy();

      await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
      expect(screen.getByText(message)).toBeTruthy();
      expect(screen.queryByRole("table")).toBeNull();
      expect(screen.queryByText("Maderas FC")).toBeNull();

      // A remount inside the cache lifetime still must not bring the old table back.
      queryClient.unmount();
      renderRoute("es", queryClient);
      expect(screen.getByText(message)).toBeTruthy();
      expect(screen.queryByRole("table")).toBeNull();
      expect(screen.queryByText("Maderas FC")).toBeNull();

      await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
      expect(
        await screen.findByRole("button", { name: "Estadísticas de Maderas FC" }),
      ).toBeTruthy();
    },
  );

  it("does not show cached team names after the name lookup is refused, and recovers", async () => {
    serve({
      teams: sequence(
        () => teamsPage(["t1", "Cuervos FC"], ["t2", "Maderas FC"]),
        fail(403, "teams.read_forbidden"),
        () => teamsPage(["t1", "Cuervos FC"], ["t2", "Maderas FC"]),
      ),
    });
    const queryClient = renderRoute();
    expect(await findMaderasInTable()).toBeTruthy();

    await act(() => queryClient.refetchQueries({ queryKey: ["teams"] }));
    expect(await screen.findByText(/No pudimos cargar los nombres/)).toBeTruthy();
    expect(screen.queryByText("Maderas FC")).toBeNull();
    expect(screen.queryByText("Cuervos FC")).toBeNull();
    expect(screen.getByRole("table")).toBeTruthy();

    await act(() => queryClient.refetchQueries({ queryKey: ["teams"] }));
    expect(await findMaderasInTable()).toBeTruthy();
  });

  it("keeps hiding cached names after a refusal followed by a transient error", async () => {
    const teamsOk = () => teamsPage(["t1", "Cuervos FC"], ["t2", "Maderas FC"]);
    serve({
      teams: sequence(
        teamsOk,
        fail(403, "teams.read_forbidden"),
        fail(500, "api.unexpected"),
        teamsOk,
      ),
    });
    const queryClient = renderRoute();
    expect(await findMaderasInTable()).toBeTruthy();

    await act(() => queryClient.refetchQueries({ queryKey: ["teams"] }));
    expect(await screen.findByText(/No pudimos cargar los nombres/)).toBeTruthy();
    await act(() => queryClient.refetchQueries({ queryKey: ["teams"] }));
    expect(screen.getByText(/No pudimos cargar los nombres/)).toBeTruthy();
    expect(screen.queryByText("Maderas FC")).toBeNull();
    expect(screen.queryByText("Cuervos FC")).toBeNull();

    await act(() => queryClient.refetchQueries({ queryKey: ["teams"] }));
    expect(await findMaderasInTable()).toBeTruthy();
  });

  it("keeps cached names across a refresh failure and says the refresh failed", async () => {
    const teamsOk = () => teamsPage(["t1", "Cuervos FC"], ["t2", "Maderas FC"]);
    serve({ teams: sequence(teamsOk, fail(500, "api.unexpected"), teamsOk) });
    const queryClient = renderRoute();
    expect(await findMaderasInTable()).toBeTruthy();

    await act(() => queryClient.refetchQueries({ queryKey: ["teams"] }));
    expect(await screen.findByText(/No pudimos actualizar los nombres/)).toBeTruthy();
    expect(within(screen.getByRole("table")).getByText("Maderas FC")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it.each([
    ["es" as const, "No encontramos esta competición"],
    ["en" as const, "We couldn't find this competition"],
  ])(
    "replaces cached standings with a not-found state on 404, through a 500 and a remount (%s)",
    async (locale, title) => {
      serve({
        standings: sequence(
          () => Response.json({ standings: snapshot }),
          fail(404, "api.not_found"),
          fail(500, "api.unexpected"),
        ),
      });
      const queryClient = renderRoute(locale);
      expect(await findMaderasInTable()).toBeTruthy();

      await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
      expect(await screen.findByText(title)).toBeTruthy();
      expect(screen.queryByRole("table")).toBeNull();
      expect(screen.queryByText("Maderas FC")).toBeNull();
      // Not a permission refusal and not a retryable load failure.
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByRole("button", { name: /Reintentar|Retry/ })).toBeNull();
      expect(screen.queryByText(/No tienes acceso|can't view/)).toBeNull();
      const way = screen.getByRole("link", {
        name: locale === "es" ? "Ver competiciones" : "View competitions",
      });
      expect(way.getAttribute("to")).toBe("/orgs/$orgId/competitions");
      expect(
        screen.queryByRole("link", { name: /Volver a la organización|Back to the organization/ }),
      ).toBeNull();

      await act(() => queryClient.refetchQueries({ queryKey: ["statistics"] }));
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.queryByText("Maderas FC")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();

      queryClient.unmount();
      renderRoute(locale, queryClient);
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.queryByRole("table")).toBeNull();
      expect(screen.queryByText("Maderas FC")).toBeNull();
    },
  );

  it("does not bring cached names back when the name lookup returns 404 and then 500", async () => {
    const teamsOk = () => teamsPage(["t1", "Cuervos FC"], ["t2", "Maderas FC"]);
    serve({
      teams: sequence(teamsOk, fail(404, "api.not_found"), fail(500, "api.unexpected")),
    });
    const queryClient = renderRoute();
    expect(await findMaderasInTable()).toBeTruthy();

    await act(() => queryClient.refetchQueries({ queryKey: ["teams"] }));
    expect(await screen.findByText(/No pudimos cargar los nombres/)).toBeTruthy();
    await act(() => queryClient.refetchQueries({ queryKey: ["teams"] }));
    expect(screen.getByText(/No pudimos cargar los nombres/)).toBeTruthy();
    expect(screen.queryByText("Maderas FC")).toBeNull();
    expect(screen.queryByText("Cuervos FC")).toBeNull();
    expect(screen.getByRole("table")).toBeTruthy();
  });
});
