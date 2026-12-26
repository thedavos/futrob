// @vitest-environment jsdom

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { EffectiveAccessDto, GetTeamPerformanceRankingResponse } from "@futrob/api-contracts";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  TEAM_PERFORMANCE_TEAMS,
  teamPerformanceRankingFixture,
} from "./team-performance.fixtures.ts";
import {
  manualDataSource,
  manualPerformanceRankingFixture,
} from "../manual-data-source.fixtures.ts";
import { TeamPerformanceRoute } from "./team-performance-page.tsx";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...props
  }: {
    to: string;
    params: Record<string, string>;
    children?: ReactNode;
  }) => (
    <a
      href={to.replaceAll(/\$(\w+)/g, (_, key: string) => encodeURIComponent(params[key] ?? ""))}
      {...props}
    >
      {children}
    </a>
  ),
}));

const RANKING_PATH =
  "/api/v1/organizations/org-1/competitions/competition-1/team-performance-ranking";
const TEAMS_PATH = "/api/v1/organizations/org-1/teams";
const ACCESS_PATH = "/api/v1/authorization/effective-access";

const access = (allowed: boolean): EffectiveAccessDto => ({
  actorId: "actor-1",
  scope: { organizationId: "org-1", competitionId: "competition-1" },
  roles: [],
  permissions: [{ permission: STATISTICS_PERMISSION.read, allowed, decidedAt: "competition" }],
});

const failure = (status: number, code: string) =>
  Response.json({ code, messageKey: `errors.${code}` }, { status });

function serve(input: {
  readonly allowed?: boolean;
  readonly ranking?: Array<() => Response | Promise<Response>>;
  readonly teams?: () => Response;
}) {
  const ranking = [...(input.ranking ?? [])];
  const fetch = vi.fn(async (request: RequestInfo | URL) => {
    const url = new URL(String(request), "https://web.test");
    if (url.pathname === ACCESS_PATH) return Response.json(access(input.allowed ?? true));
    if (url.pathname === TEAMS_PATH) {
      return input.teams ? input.teams() : Response.json({ teams: TEAM_PERFORMANCE_TEAMS });
    }
    if (url.pathname === RANKING_PATH) {
      const next = ranking.length > 1 ? ranking.shift() : ranking[0];
      return next ? next() : failure(500, "api.unexpected");
    }
    return failure(404, "api.not_found");
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const rankingCalls = (fetch: ReturnType<typeof serve>) =>
  fetch.mock.calls.filter(([request]) => String(request).includes("team-performance-ranking"));

function renderWith(input: Parameters<typeof serve>[0]) {
  serve(input);
  return renderRoute();
}

function renderRoute(locale: "es" | "en" = "es") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale={locale}>
        <TeamPerformanceRoute competitionId="competition-1" organizationId="org-1" />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

/** Background refetch of the active queries whose key mentions `key`, as on window focus. */
const refetch = (queryClient: QueryClient, key: string) =>
  act(async () => {
    await queryClient.refetchQueries({
      predicate: (query) => JSON.stringify(query.queryKey).includes(key),
      type: "active",
    });
  });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const rankingTable = () => screen.findByRole("table");

describe("team performance page", () => {
  it("explains why a competition without shots has no index", async () => {
    renderWith({
      ranking: [
        () =>
          Response.json({
            ranking: manualPerformanceRankingFixture,
            dataSource: manualDataSource,
          }),
      ],
    });

    await rankingTable();
    expect(
      screen.getByText(
        "El índice necesita los tiros para calcular la eficiencia: sin ellos ningún equipo recibe uno.",
      ),
    ).toBeTruthy();
  });

  it("announces loading outside aria-busy, hides placeholder rows, and reveals the real table once resolved", async () => {
    let resolveRanking!: (response: Response) => void;
    const pendingRanking = new Promise<Response>((resolve) => {
      resolveRanking = resolve;
    });
    const fetch = serve({ ranking: [() => pendingRanking] });
    renderRoute();

    // The region mounts empty and receives the message afterwards, so it is announced.
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");
    await waitFor(() => expect(status.textContent).toBe("Cargando ranking de rendimiento"));
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(document.querySelector("[aria-busy='true']")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("row")).toBeNull();

    await waitFor(() => expect(rankingCalls(fetch)).toHaveLength(1));

    expect(screen.getByRole("status")).toBe(status);
    expect(status.textContent).toBe("Cargando ranking de rendimiento");
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("row")).toBeNull();
    expect(screen.getByRole("heading", { name: "Ranking" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Criterio" })).toBeTruthy();
    expect(screen.queryByText("Cuervos FC")).toBeNull();
    expect(screen.queryByRole("link", { name: /clasificación oficial/i })).toBeNull();
    const tableContainer = document.querySelector("[data-slot='table-container']");
    expect(tableContainer?.getAttribute("tabindex")).toBe("-1");
    expect(tableContainer?.closest("[aria-hidden='true']")).toBeTruthy();

    resolveRanking(Response.json({ ranking: teamPerformanceRankingFixture() }));

    const table = await rankingTable();
    expect(within(table).getByText("Cuervos FC")).toBeTruthy();
    expect(within(table).getAllByRole("row").slice(1)).toHaveLength(6);
    expect(screen.getByRole("status")).toBe(status);
    expect(status.textContent).toBe("");
    expect(document.querySelector("[aria-busy='true']")).toBeNull();
  });

  it("explains that the plan does not include the ranking on a 402", async () => {
    renderWith({
      ranking: [() => failure(402, "statistics.performance_ranking_not_in_plan")],
    });

    expect(await screen.findByText("El ranking de rendimiento es de Pro y Liga")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver plan y uso" }).getAttribute("href")).toBe(
      "/orgs/org-1/settings/plan",
    );
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows KPIs, server ranking with names, expandable evidence and collapsible criteria", async () => {
    const body: GetTeamPerformanceRankingResponse = { ranking: teamPerformanceRankingFixture() };
    serve({ ranking: [() => Response.json(body)] });
    renderRoute();

    const table = await rankingTable();
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(6);
    expect(within(rows[0]!).getByText("Cuervos FC")).toBeTruthy();
    expect(within(rows[0]!).getByText("95")).toBeTruthy();
    expect(within(rows[1]!).getByText("Halcones")).toBeTruthy();
    expect(within(rows[2]!).getByText("Maderas FC")).toBeTruthy();
    expect(within(rows[3]!).getByText("Pumas del Sur")).toBeTruthy();
    expect(within(rows[3]!).getByText("Sin puntuación")).toBeTruthy();
    expect(within(rows[3]!).getByText("Falta: Eficiencia defensiva")).toBeTruthy();
    expect(within(rows[4]!).getByText("Club Atlético Tiburones del Pacífico")).toBeTruthy();
    expect(within(rows[4]!).getByText("Muestra insuficiente: 2 de 3 enfrentamientos")).toBeTruthy();
    expect(within(rows[5]!).getByText("Equipo no disponible")).toBeTruthy();
    expect(within(rows[5]!).getByText("Sin partidos oficiales")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Ver evidencia de Cuervos FC" }));
    expect(screen.getByText("+40 pts")).toBeTruthy();
    expect(screen.getByText("6 goles / 12 tiros")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Ver evidencia de Pumas del Sur" }));
    expect(screen.getByText(/Sin registro de tiros/)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Cómo se calcula" }));
    const summary = await screen.findByRole("region", { name: "Resumen del rendimiento" });
    expect(within(summary).getByText("95")).toBeTruthy();
    expect(within(summary).getByText("3 / 6")).toBeTruthy();
    expect(
      screen.getByText(
        "Versiones: team-performance-v1 · team-performance-normalization-v1 · competition-all-form-5-min-3-v1",
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Ver clasificación oficial/ }).getAttribute("href"),
    ).toBe("/orgs/org-1/competitions/competition-1/standings");
  });

  it("compares scored teams independently of the evidence and toggles weighted contributions", async () => {
    const user = userEvent.setup();
    renderWith({ ranking: [() => Response.json({ ranking: teamPerformanceRankingFixture() })] });
    const table = within(await rankingTable());
    const duel = within(screen.getByRole("region", { name: "Cara a cara" }));
    await duel.findByText("Cuervos FC");
    expect(duel.getByText("Halcones")).toBeTruthy();
    expect(duel.getByText(/Cuervos FC saca 55 puntos/)).toBeTruthy();
    expect(table.queryByRole("button", { name: /Comparar Pumas/ })).toBeNull();
    await user.click(duel.getByRole("button", { name: "Ver aportes" }));
    expect(duel.getByText("13,3")).toBeTruthy();
    expect(duel.getByText("95")).toBeTruthy();
    await user.click(duel.getByRole("button", { name: "Ver valores" }));
    await user.click(table.getByRole("button", { name: "Comparar Maderas FC como equipo B" }));
    expect(duel.getByText("Maderas FC")).toBeTruthy();
    expect(duel.queryByText("Halcones")).toBeNull();
    await user.click(table.getByRole("button", { name: "Ver evidencia de Halcones" }));
    expect(duel.getByText("Maderas FC")).toBeTruthy();
    await user.click(table.getByRole("button", { name: "Comparar Halcones como equipo A" }));
    expect(duel.getByText("Halcones")).toBeTruthy();
    expect(duel.queryByText("Cuervos FC")).toBeNull();
    await user.click(duel.getByRole("button", { name: "Cambiar equipo A, Halcones" }));
    await user.click(await screen.findByRole("menuitem", { name: /Maderas FC/ }));
    expect(duel.getByRole("button", { name: "Cambiar equipo A, Maderas FC" })).toBeTruthy();
    expect(duel.getByRole("button", { name: "Cambiar equipo B, Halcones" })).toBeTruthy();
  });

  it("keeps a tied index neutral and drops a pair if an updated ranking loses a team", async () => {
    const [first, second] = teamPerformanceRankingFixture().rows;
    const tied = teamPerformanceRankingFixture({
      rows: [first!, { ...first!, teamId: second!.teamId, position: 2 }],
    });
    const reduced = teamPerformanceRankingFixture({ rows: [first!] });
    const client = renderWith({
      ranking: [() => Response.json({ ranking: tied }), () => Response.json({ ranking: reduced })],
    });
    expect(await screen.findByText("Empate a 95 puntos.")).toBeTruthy();
    await refetch(client, "team-performance");
    await waitFor(() => expect(screen.queryByRole("region", { name: "Cara a cara" })).toBeNull());
    expect(within(await rankingTable()).getByText("Cuervos FC")).toBeTruthy();
  });

  it("marks rounded breakdown terms as approximate when unrounded sum rounds differently", async () => {
    // 3 encounters (0-0, 0-2, 0-3), 1 shot for, 12 shots against:
    // unrounded sum is 12.5 -> official server score 13, whereas 1-decimal terms sum to 12.49 -> 12.
    const boundary = teamPerformanceRankingFixture({
      rows: [
        {
          ...teamPerformanceRankingFixture().rows[0]!,
          teamId: "team-cuervos",
          position: 1,
          status: "scored",
          score: 13,
          components: {
            results: 100 / 9,
            goalDifference: 0,
            recentForm: 100 / 9,
            offensiveEfficiency: 0,
            defensiveEfficiency: (100 * 7) / 12,
          },
          evidence: {
            resultPoints: 1,
            resultMaximum: 9,
            goalDifferencePerUnit: -5 / 3,
            comparableMinimum: -5 / 3,
            comparableMaximum: 2,
            recentPoints: 1,
            recentMaximum: 9,
            goalsFor: 0,
            goalsAgainst: 5,
            shotsFor: 1,
            shotsAgainst: 12,
          },
        },
      ],
    });
    serve({ ranking: [() => Response.json({ ranking: boundary })] });
    renderRoute();

    const table = await screen.findByRole("table");
    expect(within(table).getByText("13")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Cara a cara" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Ver evidencia de Cuervos FC" }));
    expect(screen.getByText("≈ +4,4 pts")).toBeTruthy();
    expect(screen.getByText("≈ +2,2 pts")).toBeTruthy();
    expect(screen.getByText("≈ +5,8 pts")).toBeTruthy();
    expect(
      screen.getByText(
        /Desglose aproximado \(valores mostrados a 1 decimal\): ≈ 11,1×40 % \+ 0×20 % \+ ≈ 11,1×20 % \+ 0×10 % \+ ≈ 58,3×10 %\. Índice oficial calculado sin redondeo intermedio: 13 \/ 100\./,
      ),
    ).toBeTruthy();
  });

  it("explains a ranking that has not been built instead of showing an empty table", async () => {
    serve({ ranking: [() => Response.json({ ranking: null })] });
    renderRoute("en");

    expect(await screen.findByRole("heading", { name: "No performance ranking yet" })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("does not request the ranking when EffectiveAccess denies statistics", async () => {
    const fetch = serve({ allowed: false, ranking: [() => Response.json({ ranking: null })] });
    renderRoute();

    expect(
      await screen.findByRole("heading", { name: "No tienes acceso a este ranking" }),
    ).toBeTruthy();
    expect(rankingCalls(fetch)).toHaveLength(0);
  });

  it("treats a server refusal as a permission state, not as missing data", async () => {
    serve({ ranking: [() => failure(403, "statistics.read_forbidden")] });
    renderRoute();

    expect(
      await screen.findByRole("heading", { name: "No tienes acceso a este ranking" }),
    ).toBeTruthy();
  });

  it("offers a retry once automatic retries of a server failure are exhausted", async () => {
    const unavailable = () => failure(503, "api.unavailable");
    const fetch = serve({
      ranking: [
        unavailable,
        unavailable,
        unavailable,
        () => Response.json({ ranking: teamPerformanceRankingFixture() }),
      ],
    });
    renderRoute();

    await screen.findByText("No pudimos cargar el ranking de rendimiento.", undefined, {
      timeout: 8_000,
    });
    expect(rankingCalls(fetch)).toHaveLength(3);
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await rankingTable()).toBeTruthy();
    expect(rankingCalls(fetch)).toHaveLength(4);
  });

  it("keeps the ranking when team names cannot be loaded", async () => {
    serve({
      ranking: [() => Response.json({ ranking: teamPerformanceRankingFixture() })],
      teams: () => failure(403, "teams.read_forbidden"),
    });
    renderRoute();

    expect(await rankingTable()).toBeTruthy();
    expect(
      await screen.findByText(
        "No pudimos cargar los nombres de los equipos. El ranking sigue siendo válido.",
      ),
    ).toBeTruthy();
  });

  it("never brings a cached ranking back after a refusal followed by a server failure", async () => {
    const queryClient = renderWith({
      ranking: [
        () => Response.json({ ranking: teamPerformanceRankingFixture() }),
        () => failure(403, "statistics.read_forbidden"),
        () => failure(500, "api.unexpected"),
      ],
    });
    expect(await rankingTable()).toBeTruthy();

    await refetch(queryClient, "team-performance");
    expect(
      await screen.findByRole("heading", { name: "No tienes acceso a este ranking" }),
    ).toBeTruthy();

    await refetch(queryClient, "team-performance");
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Cuervos FC")).toBeNull();
    expect(screen.getByRole("heading", { name: "No tienes acceso a este ranking" })).toBeTruthy();
  });

  it("keeps the last ranking with an explicit retry when only a refresh fails", async () => {
    const queryClient = renderWith({
      ranking: [
        () => Response.json({ ranking: teamPerformanceRankingFixture() }),
        () => failure(503, "api.unavailable"),
      ],
    });
    expect(await rankingTable()).toBeTruthy();

    await refetch(queryClient, "team-performance");
    expect(
      await screen.findByText(
        "No pudimos actualizar el ranking. Se muestran los últimos datos cargados.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
  });

  it("flags a failed refresh of a ranking that is not built yet", async () => {
    const queryClient = renderWith({
      ranking: [() => Response.json({ ranking: null }), () => failure(503, "api.unavailable")],
    });
    expect(
      await screen.findByRole("heading", { name: "Aún no hay ranking de rendimiento" }),
    ).toBeTruthy();

    await refetch(queryClient, "team-performance");
    expect(
      await screen.findByText(
        "No pudimos actualizar el ranking. Se muestran los últimos datos cargados.",
      ),
    ).toBeTruthy();
  });

  it("drops cached team names once the teams read fails", async () => {
    const teams = [
      () => Response.json({ teams: TEAM_PERFORMANCE_TEAMS }),
      () => failure(403, "teams.read_forbidden"),
      () => failure(500, "api.unexpected"),
    ];
    const queryClient = renderWith({
      ranking: [() => Response.json({ ranking: teamPerformanceRankingFixture() })],
      teams: () => (teams.length > 1 ? teams.shift()! : teams[0]!)(),
    });
    expect(await within(await rankingTable()).findByText("Cuervos FC")).toBeTruthy();

    await refetch(queryClient, "teams");
    await screen.findByText(
      "No pudimos cargar los nombres de los equipos. El ranking sigue siendo válido.",
    );
    await refetch(queryClient, "teams");
    await waitFor(() => expect(teams).toHaveLength(1));
    expect(screen.queryByText("Cuervos FC")).toBeNull();
    expect(screen.getAllByText("Equipo no disponible").length).toBeGreaterThan(1);
  });
});
