// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import type { GetCurrentCompetitionFixtureResponse } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { competitionFixturePageState } from "../competition-fixture-state.ts";
import {
  fourTeamAdvanced,
  fourTeamAdvancedEncounters,
  fourTeamChampionEncounters,
  leagueOnly,
  twoLegFinal,
  twoLegFinalAggregateEncounters,
  twoLegFinalIndependentEncounters,
  sixTeamsWithByes,
  sixteenTeamKnockout,
  uncertainSources,
} from "./bracket.fixtures.ts";
import { groupsWithTies } from "./bracket-ties.fixtures.ts";
import type { FixtureTieCommands } from "../fixture-tie-commands.ts";
import type { BracketViewMode } from "./bracket-page-shared.ts";
import { CompetitionBracketPageView, type BracketResultsState } from "./bracket-page.tsx";
import { bracketResults } from "./bracket-results.ts";
import { bracketPageState, type BracketPageState } from "./bracket-state.ts";

afterEach(cleanup);

type MountOptions = {
  teamId?: string | null;
  onTeamChange?: (teamId: string | null) => void;
  view?: BracketViewMode;
  onViewChange?: (view: BracketViewMode) => void;
  results?: BracketResultsState;
  tieCommands?: FixtureTieCommands;
};

function mount(data: GetCurrentCompetitionFixtureResponse, options?: MountOptions) {
  return mountState(
    bracketPageState(
      competitionFixturePageState({ data, failed: false, refused: false, retry: () => undefined }),
    ),
    options,
  );
}

function mountState(
  state: BracketPageState,
  {
    teamId = null,
    onTeamChange = () => undefined,
    view = "canvas",
    onViewChange = () => undefined,
    results,
    tieCommands,
  }: MountOptions = {},
) {
  const rootRoute = createRootRoute({ component: Outlet });
  const routes = [
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/bracket",
      component: () => (
        <CompetitionBracketPageView
          competitionId="competition-1"
          onTeamChange={onTeamChange}
          onViewChange={onViewChange}
          organizationId="org-1"
          results={results}
          state={state}
          teamId={teamId}
          tieCommands={tieCommands}
          view={view}
        />
      ),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId",
      component: () => <p>Encounter page</p>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/fixture",
      component: () => <p>Fixture page</p>,
    }),
  ];
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({
      initialEntries: ["/orgs/org-1/competitions/competition-1/bracket"],
    }),
  });
  return render(
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <RouterProvider router={router} />
    </I18nProvider>,
  );
}

describe("CompetitionBracketPageView", () => {
  it("reserves the draw layout while the fixture loads, without putting controls in tab order", async () => {
    const { container } = mountState({ kind: "loading" });
    expect(await screen.findByRole("heading", { name: "Bracket" })).toBeTruthy();
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Cargando el cuadro");
    expect(status.closest("[aria-busy='true']")).toBeNull();
    expect(status.closest("[inert]")).toBeNull();
    const busy = container.querySelector("[aria-busy='true']");
    expect(busy?.getAttribute("aria-busy")).toBe("true");
    expect(busy?.hasAttribute("inert")).toBe(true);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Aún no hay cuadro" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Eliminación" })).toBeNull();
    expect(
      container.querySelectorAll(
        "a, button, input, select, textarea, [tabindex]:not([tabindex='-1'])",
      ),
    ).toHaveLength(0);
    const scroller = container.querySelector("[data-slot='bracket-skeleton-scroller']");
    expect(scroller).toBeTruthy();
    expect(scroller?.closest("[inert]")).toBeTruthy();
  });

  it("mirrors the list view while loading a link opened with view=list", async () => {
    const { container } = mountState({ kind: "loading" }, { view: "list" });
    expect(await screen.findByRole("heading", { name: "Bracket" })).toBeTruthy();
    expect(container.querySelector("[data-slot='bracket-skeleton-list']")).toBeTruthy();
    expect(container.querySelector("[data-slot='bracket-skeleton-scroller']")).toBeNull();
    expect(container.querySelector("[aria-busy='true']")?.hasAttribute("inert")).toBe(true);
  });

  it("links the Encounters with both Teams known and draws the rest, with one line per traced source", async () => {
    const { container } = mount(sixteenTeamKnockout);
    const region = await screen.findByRole("region", { name: "Cuadro desplazable: Eliminación" });
    expect(region.getAttribute("tabindex")).toBe("0");
    expect(within(region).getAllByRole("link")).toHaveLength(8);
    expect(within(region).getAllByRole("group", { name: /, cruce \d/ })).toHaveLength(7);
    expect(container.querySelectorAll("[data-slot=bracket-wire]")).toHaveLength(14);
    expect(
      within(region)
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(["Octavos de final", "Cuartos de final", "Semifinales", "Final"]);
    const first = within(region).getByRole("link", {
      name: /^Octavos de final, cruce 1: Cuervos FC contra Maderas FC\./,
    });
    expect(decodeURIComponent(first.getAttribute("href") ?? "")).toBe(
      "/orgs/org-1/competitions/competition-1/encounters/fixture-cup:stage:1:round:1:encounter:1",
    );
    expect(
      within(region).getByRole("group", {
        name: /^Final, cruce 1: Ganador de la semifinal 1 contra Ganador de la semifinal 2\..*Rival por definir\.$/,
      }),
    ).toBeTruthy();
  });

  it("shows no score without the Encounter list: the fixture does not carry results", async () => {
    mount(sixteenTeamKnockout);
    const region = await screen.findByRole("region", { name: /Cuadro desplazable/ });
    for (const link of within(region).getAllByRole("link")) {
      expect(link.textContent).not.toMatch(/\d\s*[-–]\s*\d/);
    }
  });

  it("keeps the draw when following a Team and only quiets the other Encounters", async () => {
    const onTeamChange = vi.fn();
    const { container } = mount(sixteenTeamKnockout, { teamId: "team-3", onTeamChange });
    expect(await screen.findByText(/1 de 15 cruces destacados/)).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /Fuera del filtro\.$/ })).toHaveLength(7);
    expect(screen.getAllByRole("group", { name: /Fuera del filtro\.$/ })).toHaveLength(7);
    expect(container.querySelectorAll("[data-slot=bracket-wire]")).toHaveLength(14);
    await userEvent.click(screen.getByRole("button", { name: "Quitar filtro" }));
    expect(onTeamChange).toHaveBeenCalledWith(null);
  });

  it("ignores a followed Team the draw does not place", async () => {
    mount(sixteenTeamKnockout, { teamId: "team-gone" });
    await screen.findByRole("region", { name: /Cuadro desplazable/ });
    expect(screen.queryByText(/cruces destacados/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Fuera del filtro/ })).toBeNull();
  });

  it("names byes without inventing a match", async () => {
    mount(sixTeamsWithByes);
    const region = await screen.findByRole("region", { name: /Cuadro desplazable/ });
    expect(screen.getByText("2 descansos")).toBeTruthy();
    expect(within(region).getAllByText("Descansa")).toHaveLength(2);
    expect(within(region).getAllByText("Sin rival")).toHaveLength(2);
    expect(within(region).queryByRole("link", { name: /Descansa/ })).toBeNull();
  });

  it("tells the reader when a place cannot be traced instead of drawing a line", async () => {
    const { container } = mount(uncertainSources);
    expect(
      await screen.findByText("1 plaza no indica de qué cruce llega, así que no tiene línea."),
    ).toBeTruthy();
    expect(container.querySelectorAll("[data-slot=bracket-wire]")).toHaveLength(5);
  });

  it("keeps the lines into a final the winners already fill and shows official scores", async () => {
    const results = {
      results: bracketResults(fourTeamAdvancedEncounters),
      failed: false,
      retry: () => undefined,
    };
    const { container } = mount(fourTeamAdvanced, { results });
    const region = await screen.findByRole("region", { name: /Cuadro desplazable/ });
    expect(
      container.querySelectorAll("[data-slot=bracket-wire][data-state=advanced]"),
    ).toHaveLength(2);
    expect(
      within(region).getByRole("link", {
        name: /^Semifinales, cruce 1: Cuervos FC contra Maderas FC\..*Oficial\. Marcador oficial 3 a 1\.$/,
      }),
    ).toBeTruthy();
    expect(
      within(region).getByRole("link", {
        name: /^Final, cruce 1: Cuervos FC contra Lobos del Norte\..*Programado\.$/,
      }),
    ).toBeTruthy();
    const summary = screen.getByRole("list", { name: "Estado de los cruces" });
    expect(within(summary).getByText("2 oficiales")).toBeTruthy();
    expect(within(summary).getByText("1 pendiente")).toBeTruthy();
    expect(within(region).getByText("Por definir")).toBeTruthy();
  });

  it("names the champion once the final is official", async () => {
    const results = {
      results: bracketResults(fourTeamChampionEncounters),
      failed: false,
      retry: () => undefined,
    };
    mount(fourTeamAdvanced, { results });
    const region = await screen.findByRole("region", { name: /Cuadro desplazable/ });
    expect(within(region).getByText("Campeón").nextElementSibling?.textContent).toBe("Cuervos FC");
  });

  it("keeps the draw when the scores cannot load and offers a retry", async () => {
    const retry = vi.fn();
    mount(fourTeamAdvanced, { results: { results: null, failed: true, retry } });
    expect(
      await screen.findByText(
        "No pudimos cargar los marcadores. El cuadro muestra solo el calendario.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("region", { name: /Cuadro desplazable/ })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Estado de los cruces" })).toBeNull();
  });

  it("names the champion of a two-match final won on matches, not goals", async () => {
    const results = {
      results: bracketResults(twoLegFinalIndependentEncounters),
      failed: false,
      retry: () => undefined,
    };
    mount(twoLegFinal, { results });
    const region = await screen.findByRole("region", { name: /Cuadro desplazable/ });
    expect(within(region).getByText("Campeón").nextElementSibling?.textContent).toBe("Cuervos FC");
  });

  it("gives the list the champion and both legs of an aggregate final", async () => {
    const results = {
      results: bracketResults(twoLegFinalAggregateEncounters),
      failed: false,
      retry: () => undefined,
    };
    mount(twoLegFinal, { results, view: "list" });
    const row = await screen.findByRole("link", { name: /^Cuervos FC vs Maderas FC/ });
    expect(row.textContent).toContain("Global oficial 2 a 1. Ida 1–0 · Vuelta 1–1");
    const champion = screen.getByRole("heading", { level: 3, name: "Campeón" });
    expect(champion.nextElementSibling?.textContent).toBe("Cuervos FC");
  });

  it("speaks both legs in the canvas card's name", async () => {
    const results = {
      results: bracketResults(twoLegFinalAggregateEncounters),
      failed: false,
      retry: () => undefined,
    };
    mount(twoLegFinal, { results });
    const region = await screen.findByRole("region", { name: /Cuadro desplazable/ });
    expect(
      within(region).getByRole("link", {
        name: /Oficial\. Global oficial 2 a 1\. Ida 1–0 · Vuelta 1–1\.$/,
      }),
    ).toBeTruthy();
  });

  it("switches to the list view through the Cuadro / Lista tabs", async () => {
    const onViewChange = vi.fn();
    mount(sixteenTeamKnockout, { onViewChange });
    await userEvent.click(await screen.findByRole("tab", { name: "Lista" }));
    expect(onViewChange).toHaveBeenCalledWith("list");
  });

  it("offers the same Encounters as a list by round", async () => {
    mount(sixteenTeamKnockout, { view: "list" });
    const row = await screen.findByRole("link", { name: /^Cuervos FC vs Maderas FC/ });
    expect(decodeURIComponent(row.getAttribute("href") ?? "")).toContain(
      "encounters/fixture-cup:stage:1:round:1:encounter:1",
    );
    const undecided = screen.getByText("Ganador de octavos 1 vs Ganador de octavos 2");
    expect(undecided.closest("a")).toBeNull();
  });

  it("sends a league without knockout to the calendar", async () => {
    mount(leagueOnly);
    expect(
      await screen.findByRole("heading", { name: "Esta competición no tiene eliminatorias" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver calendario" }).getAttribute("href")).toBe(
      "/orgs/org-1/competitions/competition-1/fixture",
    );
    expect(screen.queryByRole("region")).toBeNull();
  });
});

describe("Tied places (#357)", () => {
  const apiError = (status: number, code: string) =>
    new FutrobApiError({ status, body: { code, messageKey: `errors.${code}` } });
  const fakeTieCommands = () => ({
    resolve: vi.fn<FixtureTieCommands["resolve"]>(async () => undefined),
  });
  const reason = (value: string) =>
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value } });

  it("tells everyone which place waits on a tie, without commands or past decisions", async () => {
    mount(groupsWithTies);

    const panel = await screen.findByRole("region", { name: "Empates por resolver" });
    expect(within(panel).getByText("La organización decidirá quién avanza.")).toBeTruthy();
    expect(
      within(panel).getByText(
        "Semifinales · cruce 1 · Visitante: empate entre Lobos del Norte y Unión Marea",
      ),
    ).toBeTruthy();
    expect(within(panel).queryByText(/por decisión de la organización/)).toBeNull();
    expect(within(panel).queryByRole("button")).toBeNull();
    expect(screen.getAllByText("Empate pendiente").length).toBeGreaterThan(0);
  });

  it("hides the panel when no place is tied", async () => {
    mount(fourTeamAdvanced, { tieCommands: fakeTieCommands() });
    expect(await screen.findByRole("heading", { name: "Bracket" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Empates por resolver" })).toBeNull();
  });

  it("gives the organizer both the pending tie and the decision they can still change", async () => {
    mount(groupsWithTies, { tieCommands: fakeTieCommands() });

    const panel = await screen.findByRole("region", { name: "Empates por resolver" });
    expect(
      within(panel).getByText(
        "Semifinales · cruce 2 · Local: Club Atlético Halcones del Pacífico, por decisión de la organización",
      ),
    ).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Resolver empate" })).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Cambiar desempate" })).toBeTruthy();
  });

  it("requires a Team and a reason before resolving", async () => {
    const commands = fakeTieCommands();
    mount(groupsWithTies, { tieCommands: commands });

    fireEvent.click(await screen.findByRole("button", { name: "Resolver empate" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).queryByRole("button", { name: "Anular desempate" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar desempate" }));

    expect(await screen.findByText("Selecciona el equipo.")).toBeTruthy();
    expect(screen.getByText("Escribe el motivo.")).toBeTruthy();
    expect(commands.resolve).not.toHaveBeenCalled();
  });

  it("changes a decision with the chosen Team and a stable request id", async () => {
    const commands = fakeTieCommands();
    mount(groupsWithTies, { tieCommands: commands });

    fireEvent.click(await screen.findByRole("button", { name: "Cambiar desempate" }));
    await screen.findByRole("alertdialog");
    reason("  Sorteo en la reunión de delegados ");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar desempate" }));

    await waitFor(() => expect(commands.resolve).toHaveBeenCalledTimes(1));
    const [plan, encounter, body] = commands.resolve.mock.calls[0]!;
    expect([plan, encounter]).toEqual([
      "fixture-cup",
      "fixture-cup:stage:knockout:round:1:encounter:2",
    ]);
    expect(body).toMatchObject({
      side: "home",
      teamId: "team-3",
      reason: "Sorteo en la reunión de delegados",
    });
    expect(body.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(
      await screen.findByText("Club Atlético Halcones del Pacífico ocupa el puesto."),
    ).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("clears a decision so the place waits again", async () => {
    const commands = fakeTieCommands();
    mount(groupsWithTies, { tieCommands: commands });

    fireEvent.click(await screen.findByRole("button", { name: "Cambiar desempate" }));
    await screen.findByRole("alertdialog");
    reason("Decisión registrada por error");
    fireEvent.click(screen.getByRole("button", { name: "Anular desempate" }));

    await waitFor(() => expect(commands.resolve).toHaveBeenCalledTimes(1));
    expect(commands.resolve.mock.calls[0]![2]).toMatchObject({ side: "home", teamId: null });
    expect(
      await screen.findByText("Desempate anulado. El puesto vuelve a quedar pendiente."),
    ).toBeTruthy();
  });

  it("drops the dialog when the place stopped being tied", async () => {
    const commands = fakeTieCommands();
    commands.resolve.mockRejectedValue(apiError(409, "scheduling.fixture_tie_not_pending"));
    mount(groupsWithTies, { tieCommands: commands });

    fireEvent.click(await screen.findByRole("button", { name: "Cambiar desempate" }));
    await screen.findByRole("alertdialog");
    reason("Sorteo");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar desempate" }));

    expect(await screen.findByText(/Ese puesto ya no está empatado/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("keeps the dialog and replays the same request after an unknown outcome", async () => {
    const commands = fakeTieCommands();
    commands.resolve.mockRejectedValueOnce(new TypeError("Network interrupted"));
    mount(groupsWithTies, { tieCommands: commands });

    fireEvent.click(await screen.findByRole("button", { name: "Cambiar desempate" }));
    await screen.findByRole("alertdialog");
    reason("Sorteo");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar desempate" }));
    expect(await screen.findByText(/No sabemos si se aplicó/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Anular desempate" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Confirmar desempate" }));
    await waitFor(() => expect(commands.resolve).toHaveBeenCalledTimes(2));
    expect(commands.resolve.mock.calls[1]![2].requestId).toBe(
      commands.resolve.mock.calls[0]![2].requestId,
    );
  });
});
