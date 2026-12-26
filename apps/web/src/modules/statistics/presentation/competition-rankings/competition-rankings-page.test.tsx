// @vitest-environment jsdom

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { RankingKindDto } from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CompetitionRankingsRoute } from "./competition-rankings-page.tsx";
import {
  rankingsFixture,
  rankingsWithArrivingTeamFixture,
  teamDetailFixture,
} from "./competition-rankings.fixtures.ts";
import { manualRankingsFixture } from "../manual-data-source.fixtures.ts";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

const BASE = "/api/v1/organizations/org-1/competitions/competition-1";

type Serve = {
  readonly allowed?: readonly string[];
  readonly rankings?: () => Response | Promise<Response>;
  readonly roster?: (teamId: string) => Response | Promise<Response>;
};

function serve({
  allowed = ["statistics.read", "teams.roster.read"],
  rankings = () => Response.json(rankingsFixture),
  roster = (teamId) => Response.json(teamDetailFixture(teamId)),
}: Serve = {}) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "https://web.test");
    if (url.pathname === "/api/v1/authorization/effective-access") {
      const permissions = (url.searchParams.get("permissions") ?? "").split(",");
      return Response.json({
        actorId: "actor-1",
        scope: { organizationId: "org-1", competitionId: "competition-1" },
        roles: [],
        permissions: permissions.map((permission) => ({
          permission,
          allowed: allowed.includes(permission),
          decidedAt: "competition",
        })),
      });
    }
    if (url.pathname === `${BASE}/rankings`) return rankings();
    const team = url.pathname.match(/team-management\/([^/]+)$/);
    if (team) return roster(decodeURIComponent(team[1]!));
    return failure(404, "api.not_found");
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

/** A viewport `widthRem` wide: `(min-width: Nrem)` queries match up to that width. */
function stubViewport(widthRem: number) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: Number(/min-width: ([\d.]+)rem/.exec(query)?.[1] ?? Infinity) <= widthRem,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

const failure = (status: number, code: string) =>
  Response.json({ code, messageKey: `errors.${code}` }, { status });

function Harness({ initialKind }: { readonly initialKind: RankingKindDto }) {
  const [kind, setKind] = useState(initialKind);
  return (
    <CompetitionRankingsRoute
      competitionId="competition-1"
      onRankingKindChange={setKind}
      organizationId="org-1"
      rankingKind={kind}
    />
  );
}

function renderRoute(locale: "es" | "en" = "es", initialKind: RankingKindDto = "scorer") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale={locale}>
        <Harness initialKind={initialKind} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

/** A roster read that waits until `release` is called. */
function heldRoster() {
  let release = () => undefined as void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { released, release };
}

/** "Player · Team" of each visible row, in order; a pending name reads as its loading label. */
function nameCells() {
  return within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((row) => {
      const cell = within(row).getAllByRole("cell")[1]!;
      const loading = within(cell).queryByRole("img")?.getAttribute("aria-label");
      if (loading) return loading;
      // The identity block (player name, then Team) follows the optional crest.
      const identity = cell.firstElementChild?.lastElementChild;
      return [...(identity?.children ?? [])].map((part) => part.textContent).join(" · ");
    });
}

/** Refetches every active query and lets the result render. */
async function refetchAll(queryClient: QueryClient) {
  await act(async () => {
    await queryClient.refetchQueries({ type: "active" });
  });
}

// Phones by default; tests that need a tablet or a wide desktop widen it.
beforeEach(() => stubViewport(30));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Competition player rankings", () => {
  it("reserves the rankings layout while the first snapshot is in flight", async () => {
    let resolveRankings!: (response: Response) => void;
    const pendingRankings = new Promise<Response>((resolve) => {
      resolveRankings = resolve;
    });
    const fetch = serve({ rankings: () => pendingRankings });
    renderRoute();

    await waitFor(() =>
      expect(fetch.mock.calls.some(([input]) => String(input).includes("/rankings"))).toBe(true),
    );
    const status = screen.getByRole("status");
    await waitFor(() => expect(status.textContent).toBe("Cargando rankings…"));
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(
      screen.getByText("Más goles en partidos oficiales aprobados.").closest("[aria-busy='true']"),
    ).not.toBeNull();
    expect(screen.getByText("Jugador")).toBeTruthy();
    expect(screen.getByText("Goles")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("Aún no hay rankings")).toBeNull();
    expect(screen.queryByText("Lucía Pérez")).toBeNull();

    resolveRankings(Response.json(rankingsFixture));

    const table = await screen.findByRole("table", { name: "Ranking de goleadores" });
    expect(within(table).getByText("Lucía Pérez")).toBeTruthy();
    expect(status.isConnected).toBe(true);
    expect(status.textContent).toBe("");
    expect(table.closest("[aria-busy='true']")).toBeNull();
  });

  it("never shows zero minutes or an empty ranking for what a manual competition skips", async () => {
    stubViewport(90);
    serve({ rankings: () => Response.json(manualRankingsFixture) });
    renderRoute();

    const table = await screen.findByRole("table", { name: "Ranking de goleadores" });
    expect(within(table).queryByText(/^0( min)?$/)).toBeNull();
    expect(screen.getByText("Los resultados de esta competición se cargan a mano.")).toBeTruthy();

    await userEvent.click(screen.getByRole("tab", { name: "Porteros" }));
    expect(await screen.findByText("Esta competición no lo mide")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows not-measured instead of pending when a score-only manual competition has no snapshots", async () => {
    serve({
      rankings: () =>
        Response.json({
          rankings: [],
          dataSource: {
            resultSource: "manual",
            unavailableMetrics: [
              "goals",
              "assists",
              "yellowCards",
              "redCards",
              "minutes",
              "rating",
              "mvpAwards",
            ],
            unavailableKinds: ["scorer", "assister", "rating", "mvp", "goalkeeper"],
          },
        }),
    });
    renderRoute();

    expect(await screen.findByText("Esta competición no lo mide")).toBeTruthy();
    expect(screen.queryByText("Aún no hay rankings")).toBeNull();
  });

  it("shows the scorer ranking with criterion, eligibility and resolved names", async () => {
    serve();
    renderRoute();

    expect(await screen.findByText("Lucía Pérez", { selector: "td *" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Goleadores" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(screen.getByText("Más goles en partidos oficiales aprobados.")).toBeTruthy();
    expect(
      screen.getByText("Al menos 3 partidos o el 60 % de los minutos de su equipo."),
    ).toBeTruthy();

    const table = screen.getByRole("table", { name: "Ranking de goleadores" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell")[0]?.textContent)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(within(rows[0]!).getByText("Cuervos FC")).toBeTruthy();
    expect(within(rows[0]!).getAllByRole("cell").at(-2)?.textContent).toBe("9");
    expect(within(rows[2]!).getByText("Sin equipo")).toBeTruthy();
    expect(within(rows[2]!).getByText("Jugador sin nombre visible")).toBeTruthy();
  });

  it("changes the comparison independently from the detail, search and category", async () => {
    const user = userEvent.setup();
    serve();
    renderRoute();
    const panel = () => within(screen.getByRole("region", { name: "Cara a cara" }));
    const table = within(await screen.findByRole("table"));
    await table.findByText("Lucía Pérez");
    expect(panel().getByText("Mateo Fernández de la Torre")).toBeTruthy();
    await user.click(table.getByRole("button", { name: /Comparar como B/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(panel().getByText("Jugador sin nombre visible")).toBeTruthy();
    expect(panel().getByText(/Sin posición/)).toBeTruthy();
    await user.type(screen.getByRole("searchbox"), "Mateo");
    await user.click(screen.getByRole("tab", { name: "Asistencias" }));
    expect(panel().getByText("Lucía Pérez")).toBeTruthy();
    expect(panel().getByText("Jugador sin nombre visible")).toBeTruthy();
    await user.click(
      within(screen.getByRole("table")).getByRole("button", { name: /Comparar como A/ }),
    );
    expect(panel().getByText("Mateo Fernández de la Torre")).toBeTruthy();
    expect(panel().queryByText("Lucía Pérez")).toBeNull();
  });

  it("resets the page on a new search and keeps the official positions", async () => {
    const user = userEvent.setup();
    const ranking = rankingsFixture.rankings[0]!;
    const rows = Array.from({ length: 81 }, (_, index) => ({
      ...ranking.rows[0]!,
      playerProfileId: index === 0 ? "profile-lucia" : `other-${index}`,
      position: index + 1,
      value: 81 - index,
    }));
    serve({ rankings: () => Response.json({ rankings: [{ ...ranking, rows }] }) });
    renderRoute();
    const table = within(await screen.findByRole("table"));
    await table.findByText("Lucía Pérez");
    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(screen.getByText("11–20 de 81 jugadores")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Página 9" }));
    expect(screen.getByText("81–81 de 81 jugadores")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Página 1" }));
    expect(table.getByText("Lucía Pérez")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Página 3" }));
    expect(table.queryByText("Lucía Pérez")).toBeNull();
    await user.type(screen.getByRole("searchbox"), "Lucía");
    expect(await table.findByText("Lucía Pérez")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Siguiente" })).toBeNull();
  });

  it("shows an individual ranking without comparison controls for a single player", async () => {
    const ranking = rankingsFixture.rankings[0]!;
    serve({
      rankings: () => Response.json({ rankings: [{ ...ranking, rows: ranking.rows.slice(0, 1) }] }),
    });
    renderRoute();
    const table = within(await screen.findByRole("table"));
    expect(await table.findByText("Lucía Pérez")).toBeTruthy();
    expect(table.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("region", { name: "Cara a cara" })).toBeNull();
  });

  it("summarizes the leader, the margin and the field of the open kind", async () => {
    serve();
    renderRoute();

    await userEvent.click(await screen.findByText("Cómo se calcula"));
    const summary = await screen.findByRole("region", { name: "Resumen del ranking" });
    // Leader and best per-90 rate (9 goals in 450 minutes = 1,8).
    await waitFor(() =>
      expect(within(summary).getAllByText("Lucía Pérez · Cuervos FC")).toHaveLength(2),
    );
    expect(within(summary).getByText("+3")).toBeTruthy();
    expect(
      within(summary).getByText(
        "Sobre Mateo Fernández de la Torre · Club Atlético Halcones del Pacífico",
      ),
    ).toBeTruthy();
    // Three ranked players from two named Teams (one row has no Team).
    expect(within(summary).getByText("De 2 equipos")).toBeTruthy();
    expect(within(summary).getByText("1,8")).toBeTruthy();
    expect(screen.getByText("Oficial")).toBeTruthy();
  });

  it("opens one player's place in every ranking in a bottom sheet on phones", async () => {
    const user = userEvent.setup();
    serve();
    renderRoute();

    await screen.findByText("Lucía Pérez", { selector: "td *" });
    await user.click(screen.getByText("Lucía Pérez", { selector: "td *" }));

    const sheet = await screen.findByRole("dialog", { name: "Lucía Pérez" });
    const standings = within(sheet).getAllByRole("listitem");
    expect(standings.map((item) => item.getAttribute("data-ranking-standing"))).toEqual([
      "scorer",
      "assister",
      "rating",
      "mvp",
      "goalkeeper",
    ]);
    expect(standings[0]!.getAttribute("aria-current")).toBe("true");
    expect(within(standings[0]!).getByText("1.º de 3")).toBeTruthy();
    expect(within(standings[0]!).getByText("1,8 por 90 min")).toBeTruthy();
    expect(within(standings[1]!).getByText("2.º de 2")).toBeTruthy();
    expect(within(standings[2]!).queryByText(/por 90 min/)).toBeNull();
    expect(within(standings[3]!).getByText("No clasifica")).toBeTruthy();

    await user.click(within(sheet).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const row = screen.getByText("Lucía Pérez", { selector: "td *" }).closest("tr");
    expect(row?.getAttribute("aria-selected")).toBe("false");
  });

  it("opens the detail in a dialog on tablets, without a side panel", async () => {
    const user = userEvent.setup();
    stubViewport(48);
    serve();
    renderRoute();

    await screen.findByText("Mateo Fernández de la Torre", { selector: "td *" });
    expect(screen.queryByRole("complementary")).toBeNull();
    await user.click(screen.getByText("Mateo Fernández de la Torre", { selector: "td *" }));
    const dialog = await screen.findByRole("dialog", { name: "Mateo Fernández de la Torre" });
    expect(within(dialog).getByText("Club Atlético Halcones del Pacífico")).toBeTruthy();
    expect(within(dialog).getByText("1.º de 2")).toBeTruthy();
  });

  it("keeps the detail beside the table on wide screens across kinds, even empty ones", async () => {
    const user = userEvent.setup();
    stubViewport(80);
    // Goalkeepers not computed yet; MVP computed with nobody in it.
    serve({
      rankings: () =>
        Response.json({
          rankings: rankingsFixture.rankings.filter((snapshot) => snapshot.kind !== "goalkeeper"),
        }),
    });
    renderRoute();

    expect(screen.queryByRole("complementary")).toBeNull();
    await screen.findByText("Lucía Pérez", { selector: "td *" });
    await user.click(screen.getByText("Lucía Pérez", { selector: "td *" }));
    expect(screen.getByRole("complementary", { name: "Lucía Pérez" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();

    const currentKind = () =>
      within(screen.getByRole("complementary", { name: "Lucía Pérez" }))
        .getAllByRole("listitem")
        .find((item) => item.getAttribute("aria-current") === "true");

    await user.click(screen.getByRole("tab", { name: "Asistencias" }));
    expect(currentKind()?.getAttribute("data-ranking-standing")).toBe("assister");

    await user.click(screen.getByRole("tab", { name: "MVP" }));
    expect(screen.getByText("Nadie entra todavía en este ranking")).toBeTruthy();
    expect(within(currentKind()!).getByText("No clasifica")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Porteros" }));
    expect(screen.getByText("Aún no hay rankings")).toBeTruthy();
    expect(within(currentKind()!).getByText("Sin calcular")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("waits for names before searching instead of announcing no matches", async () => {
    const user = userEvent.setup();
    let release = () => undefined as void;
    const rostersReady = new Promise<void>((resolve) => {
      release = resolve;
    });
    serve({
      roster: async (teamId) => {
        await rostersReady;
        return Response.json(teamDetailFixture(teamId));
      },
    });
    renderRoute();

    await screen.findByRole("table", { name: "Ranking de goleadores" });
    await user.type(screen.getByRole("searchbox", { name: "Buscar jugador" }), "mateo");
    expect(screen.getByText("Cargando nombres para buscar…")).toBeTruthy();
    expect(screen.queryByText("Ningún jugador coincide")).toBeNull();
    expect(screen.getByRole("searchbox", { name: "Buscar jugador" })).toHaveProperty(
      "value",
      "mateo",
    );

    release();
    expect(await screen.findByText("1 de 3 jugadores")).toBeTruthy();
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(1);
    expect(within(rows[0]!).getAllByRole("cell")[0]?.textContent).toBe("2");
    expect(within(rows[0]!).getByText("Mateo Fernández de la Torre")).toBeTruthy();
  });

  it("does not rate goalkeeper saves per 90 minutes", async () => {
    serve();
    renderRoute("es", "goalkeeper");

    await userEvent.click(await screen.findByText("Cómo se calcula"));
    const summary = await screen.findByRole("region", { name: "Resumen del ranking" });
    expect(within(summary).getByText("No aplica")).toBeTruthy();
    expect(
      within(summary).getByText("Los minutos incluyen partidos fuera de la portería."),
    ).toBeTruthy();
  });

  it("filters players by name without renumbering and offers to clear a search with no match", async () => {
    const user = userEvent.setup();
    serve();
    renderRoute();

    await screen.findByText("Lucía Pérez", { selector: "td *" });
    const search = screen.getByRole("searchbox", { name: "Buscar jugador" });
    await user.type(search, "mateo");
    const table = screen.getByRole("table", { name: "Ranking de goleadores" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(1);
    expect(within(rows[0]!).getAllByRole("cell")[0]?.textContent).toBe("2");
    expect(screen.getByText("1 de 3 jugadores")).toBeTruthy();

    await user.clear(search);
    await user.type(search, "zzz");
    expect(screen.getByText("Ningún jugador coincide")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(4);
  });

  it("switches kind from the keyboard and formats the average rating", async () => {
    const user = userEvent.setup();
    serve();
    renderRoute("en");

    const scorers = await screen.findByRole("tab", { name: "Top scorers" });
    await screen.findByText("Lucía Pérez", { selector: "td *" });
    scorers.focus();
    await user.keyboard("{ArrowRight}{ArrowRight}{Enter}");

    const table = await screen.findByRole("table", { name: "Average rating ranking" });
    expect(screen.getByRole("tab", { name: "Rating" }).getAttribute("aria-selected")).toBe("true");
    expect(within(table).getByRole("columnheader", { name: "Avg. rating" })).toBeTruthy();
    expect(within(table).getByText("8.25")).toBeTruthy();
  });

  it("explains a kind whose snapshot nobody qualifies for", async () => {
    serve();
    renderRoute("es", "mvp");

    expect(await screen.findByText("Nadie entra todavía en este ranking")).toBeTruthy();
    expect(screen.getByText("Más premios MVP en partidos oficiales aprobados.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("explains rankings that have not been computed yet", async () => {
    serve({ rankings: () => Response.json({ rankings: [] }) });
    renderRoute();

    expect(await screen.findByText("Aún no hay rankings")).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("shows a permission state without requesting rankings when statistics.read is denied", async () => {
    const fetch = serve({ allowed: [] });
    renderRoute();

    expect(await screen.findByText("No tienes acceso a los rankings")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Volver a la competición" })).toBeTruthy();
    expect(fetch.mock.calls.some(([input]) => String(input).includes("/rankings"))).toBe(false);
  });

  it("treats an API refusal as a permission state, not an empty ranking", async () => {
    serve({ rankings: () => failure(403, "statistics.read_forbidden") });
    renderRoute();

    expect(await screen.findByText("No tienes acceso a los rankings")).toBeTruthy();
    expect(screen.queryByText("Aún no hay rankings")).toBeNull();
  });

  it("asks each row's Team for its roster, without a competition-wide roster gate", async () => {
    // Roster access is decided per Team: competition scope grants statistics only.
    const fetch = serve({ allowed: ["statistics.read"] });
    renderRoute();

    expect(await screen.findByText("Lucía Pérez", { selector: "td *" })).toBeTruthy();
    expect(
      screen.getByText("Club Atlético Halcones del Pacífico", { selector: "td *" }),
    ).toBeTruthy();
    const rosterPaths = fetch.mock.calls
      .map(([input]) => new URL(String(input), "https://web.test").pathname)
      .filter((path) => path.includes("team-management"))
      .sort();
    expect(rosterPaths).toEqual([
      `${BASE}/team-management/team-cuervos`,
      `${BASE}/team-management/team-halcones`,
    ]);
    const accessCalls = fetch.mock.calls.filter(([input]) =>
      String(input).includes("effective-access"),
    );
    expect(accessCalls).toHaveLength(1);
    expect(accessCalls.some(([input]) => String(input).includes("teamId="))).toBe(false);
  });

  it("hides only the names of a Team whose roster is refused", async () => {
    serve({
      allowed: ["statistics.read"],
      roster: (teamId) =>
        teamId === "team-halcones"
          ? failure(403, "teams.roster_forbidden")
          : Response.json(teamDetailFixture(teamId)),
    });
    const queryClient = renderRoute();

    expect(await screen.findByText("Lucía Pérez", { selector: "td *" })).toBeTruthy();
    expect(screen.getByText("Cuervos FC", { selector: "td *" })).toBeTruthy();
    expect(
      screen.getByText(
        "Tu acceso no incluye algunas plantillas, así que no mostramos los nombres de esos equipos ni de sus jugadores.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Club Atlético Halcones del Pacífico")).toBeNull();
    expect(screen.queryByText("Mateo Fernández de la Torre")).toBeNull();
    expect(screen.getAllByText("Equipo sin nombre visible")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();

    // Per-Team reads live under the rankings scope, apart from Team management's cache.
    const rosterKeys = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey)
      .filter((key) => key.includes("roster"));
    expect(rosterKeys).toEqual(
      expect.arrayContaining([
        ["statistics", "competition-rankings", "org-1", "competition-1", "roster", "team-cuervos"],
        ["statistics", "competition-rankings", "org-1", "competition-1", "roster", "team-halcones"],
      ]),
    );
  });

  it("keeps rows without names when every roster is refused", async () => {
    serve({ allowed: ["statistics.read"], roster: () => failure(403, "teams.roster_forbidden") });
    renderRoute();

    expect(
      await screen.findByText(
        "Tu acceso no incluye las plantillas, así que no mostramos nombres de jugadores ni equipos.",
      ),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("table")).getAllByText("Jugador sin nombre visible"),
    ).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("offers a retry for names and for a failed load", async () => {
    const user = userEvent.setup();
    let rosterFails = true;
    let rankingsFail = true;
    serve({
      rankings: () =>
        rankingsFail ? failure(503, "api.unavailable") : Response.json(rankingsFixture),
      roster: (teamId) =>
        rosterFails ? failure(503, "api.unavailable") : Response.json(teamDetailFixture(teamId)),
    });
    renderRoute();

    expect(await screen.findByText("No pudimos cargar los rankings.")).toBeTruthy();
    rankingsFail = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(
      await screen.findByText("No pudimos cargar los nombres de jugadores y equipos."),
    ).toBeTruthy();
    rosterFails = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Lucía Pérez", { selector: "td *" })).toBeTruthy();
  });

  it("never brings back denied rankings when a refusal is followed by a failure", async () => {
    let next: () => Response = () => Response.json(rankingsFixture);
    serve({ rankings: () => next() });
    const queryClient = renderRoute();
    expect(await screen.findByText("Lucía Pérez", { selector: "td *" })).toBeTruthy();

    next = () => failure(403, "statistics.read_forbidden");
    await refetchAll(queryClient);
    expect(await screen.findByText("No tienes acceso a los rankings")).toBeTruthy();

    next = () => failure(500, "api.internal_error");
    await refetchAll(queryClient);
    expect(screen.getByText("No tienes acceso a los rankings")).toBeTruthy();
    expect(screen.queryByText("Lucía Pérez")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();

    next = () => failure(401, "auth.unauthenticated");
    await refetchAll(queryClient);
    expect(screen.getByText("No tienes acceso a los rankings")).toBeTruthy();
    expect(screen.queryByText("Lucía Pérez")).toBeNull();
  });

  it("keeps the last rankings only with an explicit refresh failure and retry", async () => {
    const user = userEvent.setup();
    let next: () => Response = () => Response.json(rankingsFixture);
    serve({ rankings: () => next() });
    const queryClient = renderRoute();
    expect(await screen.findByText("Lucía Pérez", { selector: "td *" })).toBeTruthy();

    next = () => failure(503, "api.unavailable");
    await refetchAll(queryClient);
    expect(
      await screen.findByText(
        "No pudimos actualizar los rankings. Mostramos los últimos datos cargados.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Lucía Pérez", { selector: "td *" })).toBeTruthy();

    next = () => Response.json(rankingsFixture);
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() =>
      expect(
        screen.queryByText(
          "No pudimos actualizar los rankings. Mostramos los últimos datos cargados.",
        ),
      ).toBeNull(),
    );
    expect(screen.getByText("Lucía Pérez", { selector: "td *" })).toBeTruthy();
  });

  it("keeps a cached empty result only with an explicit refresh failure", async () => {
    let next: () => Response = () => Response.json({ rankings: [] });
    serve({ rankings: () => next() });
    const queryClient = renderRoute();
    expect(await screen.findByText("Aún no hay rankings")).toBeTruthy();

    next = () => failure(503, "api.unavailable");
    await refetchAll(queryClient);
    expect(
      await screen.findByText(
        "No pudimos actualizar los rankings. Mostramos los últimos datos cargados.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Aún no hay rankings")).toBeTruthy();
  });

  it("drops roster names once a roster is refused, even if a later read fails", async () => {
    let roster: (teamId: string) => Response = (teamId) => Response.json(teamDetailFixture(teamId));
    serve({ roster: (teamId) => roster(teamId) });
    const queryClient = renderRoute();
    expect(await screen.findByText("Lucía Pérez", { selector: "td *" })).toBeTruthy();

    roster = () => failure(403, "teams.roster_forbidden");
    await refetchAll(queryClient);
    await screen.findAllByText("Equipo sin nombre visible");
    expect(screen.queryByText("Lucía Pérez")).toBeNull();
    expect(screen.queryByText("Cuervos FC")).toBeNull();

    roster = () => failure(500, "api.internal_error");
    await refetchAll(queryClient);
    expect(screen.queryByText("Lucía Pérez")).toBeNull();
    expect(screen.queryByText("Cuervos FC")).toBeNull();
    expect(
      within(screen.getByRole("table")).getAllByText("Jugador sin nombre visible"),
    ).toHaveLength(3);
  });
  it("keeps resolved names while only a newly ranked Team's roster loads", async () => {
    const lobos = heldRoster();
    let rankings = rankingsFixture;
    serve({
      rankings: () => Response.json(rankings),
      roster: async (teamId) => {
        if (teamId === "team-lobos") await lobos.released;
        return Response.json(teamDetailFixture(teamId));
      },
    });
    const queryClient = renderRoute();
    expect(await screen.findByText("Lucía Pérez", { selector: "td *" })).toBeTruthy();

    rankings = rankingsWithArrivingTeamFixture;
    await refetchAll(queryClient);

    // Resolved Teams keep their names; the new Team's row and the row without a Team (any
    // roster could still name it) wait, and nothing is named from an id.
    await waitFor(() => expect(nameCells()).toHaveLength(4));
    expect(nameCells()).toEqual([
      "Lucía Pérez · Cuervos FC",
      "Mateo Fernández de la Torre · Club Atlético Halcones del Pacífico",
      "Cargando nombre",
      "Cargando nombre",
    ]);
    // The summary keeps naming the resolved leader, runner-up and best per-90 rate.
    const summary = screen.getByRole("region", { name: "Resumen del ranking" });
    expect(within(summary).getAllByText("Lucía Pérez · Cuervos FC")).toHaveLength(2);
    expect(
      within(summary).getByText(
        "Sobre Mateo Fernández de la Torre · Club Atlético Halcones del Pacífico",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/team-lobos|profile-tomas/)).toBeNull();
    expect(screen.queryByText("Equipo sin nombre visible")).toBeNull();

    const user = userEvent.setup();
    const pending = within(screen.getByRole("table")).getAllByRole("img", {
      name: "Cargando nombre",
    });
    await user.click(pending[1]!);
    expect(await screen.findByRole("dialog", { name: "Cargando nombre" })).toBeTruthy();
    lobos.release();
    expect(await screen.findByRole("dialog", { name: "Tomás Rivas" })).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("Tomás Rivas", { selector: "td *" })).toBeTruthy();
    expect(nameCells()).toEqual([
      "Lucía Pérez · Cuervos FC",
      "Mateo Fernández de la Torre · Club Atlético Halcones del Pacífico",
      "Jugador sin nombre visible · Sin equipo",
      "Tomás Rivas · Lobos del Sur",
    ]);
  });

  it("keeps other Teams' names while a missing roster read loads again", async () => {
    let halcones: ReturnType<typeof heldRoster> | null = null;
    serve({
      roster: async (teamId) => {
        if (teamId === "team-halcones" && halcones) await halcones.released;
        return Response.json(teamDetailFixture(teamId));
      },
    });
    const queryClient = renderRoute();
    expect(
      await screen.findByText("Mateo Fernández de la Torre", { selector: "td *" }),
    ).toBeTruthy();

    halcones = heldRoster();
    await act(async () => {
      void queryClient.resetQueries({
        queryKey: [
          "statistics",
          "competition-rankings",
          "org-1",
          "competition-1",
          "roster",
          "team-halcones",
        ],
      });
    });

    await waitFor(() =>
      expect(nameCells()).toEqual([
        "Lucía Pérez · Cuervos FC",
        "Cargando nombre",
        "Cargando nombre",
      ]),
    );
    expect(screen.queryByText("Club Atlético Halcones del Pacífico")).toBeNull();

    halcones.release();
    expect(
      await screen.findByText("Mateo Fernández de la Torre", { selector: "td *" }),
    ).toBeTruthy();
  });

  it("never names rows from a roster answered for another Team or competition", async () => {
    serve({
      roster: (teamId) => {
        const detail = teamDetailFixture(teamId);
        if (teamId === "team-halcones") {
          return Response.json({
            ...detail,
            entry: { ...detail.entry, competitionId: "competition-2" },
          });
        }
        if (teamId === "team-cuervos") return Response.json(teamDetailFixture("team-lobos"));
        return Response.json(detail);
      },
    });
    renderRoute();

    await waitFor(() =>
      expect(nameCells()).toEqual([
        "Jugador sin nombre visible · Equipo sin nombre visible",
        "Jugador sin nombre visible · Equipo sin nombre visible",
        "Jugador sin nombre visible · Sin equipo",
      ]),
    );
    expect(screen.queryByText(/Mateo|Halcones|Lobos|Tomás/)).toBeNull();
  });

  it("keeps a failed roster's retry and the resolved names while a new Team loads", async () => {
    const lobos = heldRoster();
    let rankings = rankingsFixture;
    serve({
      rankings: () => Response.json(rankings),
      roster: async (teamId) => {
        if (teamId === "team-halcones") return failure(503, "api.unavailable");
        if (teamId === "team-lobos") await lobos.released;
        return Response.json(teamDetailFixture(teamId));
      },
    });
    const queryClient = renderRoute();
    expect(
      await screen.findByText("No pudimos cargar los nombres de jugadores y equipos."),
    ).toBeTruthy();

    rankings = rankingsWithArrivingTeamFixture;
    await refetchAll(queryClient);

    await waitFor(() => expect(nameCells()).toHaveLength(4));
    expect(nameCells()).toEqual([
      "Lucía Pérez · Cuervos FC",
      "Jugador sin nombre visible · Equipo sin nombre visible",
      "Cargando nombre",
      "Cargando nombre",
    ]);
    expect(screen.getByText("No pudimos cargar los nombres de jugadores y equipos.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
    lobos.release();
    expect(await screen.findByText("Tomás Rivas", { selector: "td *" })).toBeTruthy();
  });
});
