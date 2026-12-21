// @vitest-environment jsdom

import type {
  CompetitionFormatDto,
  GetCurrentCompetitionFixtureResponse,
  PreviewCompetitionFixtureResponse,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { useSyncExternalStore } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CompetitionFixturePageView } from "./competition-fixture-page.tsx";
import { groupsKnockoutFixture, noFixture } from "./competition-fixture.fixtures.ts";
import {
  competitionFixturePageState,
  type FixtureGenerateSource,
} from "./competition-fixture-state.ts";
import { FIXTURE_CALENDAR_NOW, leagueFixture } from "./fixture-calendar.fixtures.ts";
import { fixtureCalendarSearchSchema } from "./fixture-calendar-search.ts";
import type { FixtureCommands } from "./swiss-fixture-commands.ts";

vi.mock("@/modules/billing/presentation/plan-upsell-alert.tsx", () => ({
  PlanUpsellAlert: ({ code }: { readonly code: string }) => <p>upsell {code}</p>,
}));

const retry = () => undefined;
const apiError = (status: number, code: string) =>
  new FutrobApiError({ status, body: { code, messageKey: `errors.${code}` } });
const previewResponse: PreviewCompetitionFixtureResponse = {
  fixture: groupsKnockoutFixture.fixture!,
  teams: groupsKnockoutFixture.teams,
};

function fakeCommands() {
  return {
    generate: vi.fn<FixtureCommands["generate"]>(async () => undefined),
    preview: vi.fn<FixtureCommands["preview"]>(async () => previewResponse),
    editEncounter: vi.fn<FixtureCommands["editEncounter"]>(async () => undefined),
    withdraw: vi.fn<FixtureCommands["withdraw"]>(async () => undefined),
    closeRound: vi.fn<FixtureCommands["closeRound"]>(async () => undefined),
  };
}

const source = (format: CompetitionFormatDto, teamCount = 8): FixtureGenerateSource => ({
  status: "published",
  format,
  timeZone: "America/Lima",
  teamCount,
});

function renderEmpty(commands: FixtureCommands, generate: FixtureGenerateSource | null) {
  const state = competitionFixturePageState({
    data: noFixture,
    failed: false,
    refused: false,
    retry,
    generate,
  });
  render(
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <CompetitionFixturePageView
        commands={commands}
        competitionId="competition-1"
        organizationId="org-1"
        state={state}
      />
    </I18nProvider>,
  );
}

/** A generated league behind the router its calendar reads; a reader gets no source and no edit. */
function renderLeague(commands: FixtureCommands, manages: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })),
  );
  const stateOf = (data: GetCurrentCompetitionFixtureResponse) =>
    competitionFixturePageState({
      data,
      failed: false,
      refused: false,
      retry,
      generate: manages ? { ...source("league"), timeZone: "Europe/Madrid" } : null,
      canEdit: manages,
    });
  // Stands in for the query cache: a reread swaps the data under the mounted page.
  let state = stateOf(leagueFixture);
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const root = createRootRoute({ component: Outlet });
  const fixture = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/competitions/$competitionId/fixture",
    validateSearch: fixtureCalendarSearchSchema,
    component: function Page() {
      return (
        <CompetitionFixturePageView
          commands={commands}
          competitionId="competition-1"
          now={FIXTURE_CALENDAR_NOW}
          organizationId="org-1"
          state={useSyncExternalStore(subscribe, () => state)}
        />
      );
    },
  });
  const history = createMemoryHistory({
    initialEntries: ["/orgs/org-1/competitions/competition-1/fixture"],
  });
  render(
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <RouterProvider router={createRouter({ routeTree: root.addChildren([fixture]), history })} />
    </I18nProvider>,
  );
  return {
    reread: (data: GetCurrentCompetitionFixtureResponse) =>
      act(() => {
        state = stateOf(data);
        for (const listener of listeners) listener();
      }),
  };
}

/** The league as reread after its first Encounter moved. */
function editedLeague(scheduledStartAt: string): GetCurrentCompetitionFixtureResponse {
  const fixture = leagueFixture.fixture!;
  const [stage] = fixture.stages;
  const [round, ...rounds] = stage!.rounds;
  const [moved, ...rest] = round!.encounters;
  return {
    ...leagueFixture,
    fixture: {
      ...fixture,
      stages: [
        {
          ...stage!,
          rounds: [
            { ...round!, encounters: [{ ...moved!, scheduledStartAt }, ...rest] },
            ...rounds,
          ],
        },
        ...fixture.stages.slice(1),
      ],
    },
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("generating a calendar", () => {
  it("previews what the server would save and generates only once confirmed", async () => {
    const commands = fakeCommands();
    renderEmpty(commands, source("league", 4));

    expect(screen.getByText("Todos contra todos entre los 4 equipos aprobados.")).toBeTruthy();
    type("Inicio de la ronda 1", "2030-01-15T20:00");
    fireEvent.click(screen.getByRole("checkbox", { name: "Ida y vuelta" }));
    click("Ver vista previa");

    const request = {
      generationVersion: 1,
      startsAt: "2030-01-16T01:00:00.000Z",
      roundIntervalDays: 7,
      homeAndAway: true,
    };
    await waitFor(() => expect(commands.preview).toHaveBeenCalledWith(request));
    const summary = await screen.findByText(/4 rondas y 7 enfrentamientos, .* Aún no se guardó/);
    expect(summary).toBeTruthy();
    expect(
      within(screen.getByRole("region", { name: "Calendario de la vista previa" })).getByText(
        /Cuervos FC VS Maderas FC/,
      ),
    ).toBeTruthy();
    expect(commands.generate).not.toHaveBeenCalled();

    click("Generar calendario");
    // The previewed seed pins the Teams it was made with.
    await waitFor(() =>
      expect(commands.generate).toHaveBeenCalledWith({
        ...request,
        seed: previewResponse.fixture.seed,
      }),
    );
    expect(await screen.findByText("Calendario generado.")).toBeTruthy();
  });

  it.each([
    [
      "groups-knockout",
      { groups: { count: 2, qualifiersPerGroup: 2 } },
      ["Número de grupos", "Clasificados por grupo", "Ida y vuelta"],
    ],
    ["league-playoffs", { playoffs: { teamCount: 4 } }, ["Equipos en playoffs", "Ida y vuelta"]],
    ["knockout", {}, []],
    ["swiss", { swiss: { rounds: 3 } }, ["Número de rondas"]],
  ] as const)("asks %s only for what it reads", async (format, extra, asked) => {
    const commands = fakeCommands();
    renderEmpty(commands, source(format));

    const optional = [
      "Número de grupos",
      "Clasificados por grupo",
      "Equipos en playoffs",
      "Número de rondas",
      "Ida y vuelta",
    ];
    for (const label of optional) {
      expect(screen.queryAllByLabelText(label).length > 0).toBe(
        (asked as readonly string[]).includes(label),
      );
    }
    type("Inicio de la ronda 1", "2030-01-15T20:00");
    click("Ver vista previa");
    await waitFor(() =>
      expect(commands.preview).toHaveBeenCalledWith({
        generationVersion: 1,
        startsAt: "2030-01-16T01:00:00.000Z",
        roundIntervalDays: 7,
        homeAndAway: false,
        ...extra,
      }),
    );
  });

  it("explains invalid values beside their field without asking the server", async () => {
    const commands = fakeCommands();
    renderEmpty(commands, source("groups-knockout"));

    type("Número de grupos", "5");
    click("Ver vista previa");

    expect(await screen.findByText("Indica una fecha y hora futuras.")).toBeTruthy();
    expect(screen.getByText("Indica entre 2 y 4 grupos.")).toBeTruthy();
    expect(commands.preview).not.toHaveBeenCalled();
  });

  it("drops a preview once a field changes, so what is generated is what was seen", async () => {
    const commands = fakeCommands();
    renderEmpty(commands, source("league"));

    type("Inicio de la ronda 1", "2030-01-15T20:00");
    click("Ver vista previa");
    await screen.findByRole("region", { name: "Calendario de la vista previa" });
    type("Días entre rondas", "3");

    expect(screen.queryByRole("region", { name: "Calendario de la vista previa" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Generar calendario" })).toBeNull();
  });

  it("shows the plan upsell for a format outside the plan", async () => {
    const commands = fakeCommands();
    commands.preview.mockRejectedValue(apiError(402, "competitions.format_not_in_plan"));
    renderEmpty(commands, source("groups-knockout"));

    type("Inicio de la ronda 1", "2030-01-15T20:00");
    click("Ver vista previa");

    expect(await screen.findByText("upsell competitions.format_not_in_plan")).toBeTruthy();
  });

  it("names a generation conflict instead of a generic failure", async () => {
    const commands = fakeCommands();
    commands.generate.mockRejectedValue(apiError(409, "scheduling.fixture_generation_conflict"));
    renderEmpty(commands, source("league"));

    type("Inicio de la ronda 1", "2030-01-15T20:00");
    click("Ver vista previa");
    await screen.findByRole("region", { name: "Calendario de la vista previa" });
    click("Generar calendario");

    expect(
      await screen.findByText(/Ya existe un calendario generado con otros datos/),
    ).toBeTruthy();
  });

  it("drops a preview the approved Teams outdated and asks for a new one", async () => {
    const commands = fakeCommands();
    commands.generate.mockRejectedValue(apiError(409, "scheduling.fixture_seed_conflict"));
    renderEmpty(commands, source("league"));

    type("Inicio de la ronda 1", "2030-01-15T20:00");
    click("Ver vista previa");
    await screen.findByRole("region", { name: "Calendario de la vista previa" });
    click("Generar calendario");

    expect(await screen.findByText(/Los equipos aprobados cambiaron/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Calendario de la vista previa" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ver vista previa" })).toBeTruthy();
  });

  it.each([
    [
      { ...source("league"), status: "draft" },
      "Publica la competición para generar su calendario.",
    ],
    [{ ...source("league"), status: "finished" }, /no admite generar un calendario/],
    [source("league", 1), /al menos 2 equipos aprobados/],
    [source("groups-knockout", 3), /al menos 4 equipos aprobados/],
  ] as const)("says why it cannot generate instead of offering the form", (generate, copy) => {
    renderEmpty(fakeCommands(), generate);

    expect(screen.queryByRole("button", { name: "Ver vista previa" })).toBeNull();
    expect(screen.getByText(copy)).toBeTruthy();
  });

  it("offers nothing to a reader", () => {
    renderEmpty(fakeCommands(), null);

    expect(screen.queryByRole("button", { name: "Ver vista previa" })).toBeNull();
    expect(screen.getByText("Aún no hay calendario")).toBeTruthy();
  });
});

describe("replacing and editing a generated calendar", () => {
  it("asks once more before replacing, as the next generation", async () => {
    const commands = fakeCommands();
    renderLeague(commands, true);

    fireEvent.click(await screen.findByRole("button", { name: "Regenerar calendario" }));
    expect(screen.getByText(/reemplaza al actual con sus fechas y cruces/)).toBeTruthy();
    type("Inicio de la ronda 1", "2030-01-15T20:00");
    click("Ver vista previa");
    await screen.findByRole("region", { name: "Calendario de la vista previa" });
    click("Reemplazar calendario");

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/No se puede deshacer/)).toBeTruthy();
    expect(commands.generate).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Reemplazar calendario" }));

    await waitFor(() => expect(commands.generate).toHaveBeenCalledTimes(1));
    expect(commands.generate.mock.calls[0]![0].generationVersion).toBe(2);
    expect(await screen.findByText("Calendario reemplazado.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Regenerar calendario" })).toBeTruthy();
  });

  it("explains that official results keep the calendar in place", async () => {
    const commands = fakeCommands();
    commands.generate.mockRejectedValue(apiError(409, "scheduling.fixture_supersede_conflict"));
    renderLeague(commands, true);

    fireEvent.click(await screen.findByRole("button", { name: "Regenerar calendario" }));
    type("Inicio de la ronda 1", "2030-01-15T20:00");
    click("Ver vista previa");
    await screen.findByRole("region", { name: "Calendario de la vista previa" });
    click("Reemplazar calendario");
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Reemplazar calendario",
      }),
    );

    expect(await screen.findByText(/ya tiene resultados oficiales aprobados/)).toBeTruthy();
  });

  it("moves a kickoff, read in the competition time zone, with its reason", async () => {
    const commands = fakeCommands();
    renderLeague(commands, true);

    fireEvent.click(
      await screen.findByRole("button", { name: "Acciones de Atlas FC contra Norte United" }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Editar enfrentamiento" }));
    await screen.findByRole("dialog");
    expect(screen.getByLabelText<HTMLInputElement>("Fecha").value).toBe("2026-11-09");
    expect(screen.getByLabelText<HTMLInputElement>("Hora").value).toBe("21:00");
    type("Motivo", "Cancha ocupada");
    click("Revisar cambios");
    expect(
      await screen.findByText("Cambia la fecha, la hora o el cruce antes de guardar."),
    ).toBeTruthy();

    expect(commands.editEncounter).not.toHaveBeenCalled();
    type("Hora", "22:30");
    click("Revisar cambios");
    expect(commands.editEncounter).not.toHaveBeenCalled();
    expect(screen.getByText("Nuevo horario")).toBeTruthy();
    click("Editar");
    expect(screen.getByLabelText<HTMLInputElement>("Hora").value).toBe("22:30");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Motivo").value).toBe("Cancha ocupada");
    click("Revisar cambios");
    click("Guardar cambios");

    await waitFor(() => expect(commands.editEncounter).toHaveBeenCalledTimes(1));
    const [plan, encounter, body] = commands.editEncounter.mock.calls[0]!;
    expect([plan, encounter]).toEqual(["league-plan", "league-plan:stage:1:round:1:encounter:1"]);
    expect(body).toMatchObject({
      scheduledStartAt: "2026-11-09T21:30:00.000Z",
      reason: "Cancha ocupada",
    });
    expect(await screen.findByText("Enfrentamiento actualizado.")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("replays an uncertain save as sent, and gives a changed edit its own request id", async () => {
    const commands = fakeCommands();
    commands.editEncounter.mockRejectedValueOnce(new TypeError("Network interrupted"));
    commands.editEncounter.mockRejectedValueOnce(new TypeError("Network interrupted"));
    renderLeague(commands, true);

    fireEvent.click(
      await screen.findByRole("button", { name: "Acciones de Atlas FC contra Norte United" }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Editar enfrentamiento" }));
    await screen.findByRole("dialog");
    type("Hora", "22:30");
    type("Motivo", "Cancha ocupada");
    click("Revisar cambios");
    click("Guardar cambios");
    expect(await screen.findByText(/No sabemos si se aplicó/)).toBeTruthy();
    click("Guardar cambios");
    await waitFor(() => expect(commands.editEncounter).toHaveBeenCalledTimes(2));
    click("Editar");
    type("Hora", "23:00");
    click("Revisar cambios");
    click("Guardar cambios");

    await waitFor(() => expect(commands.editEncounter).toHaveBeenCalledTimes(3));
    const [first, retry, changed] = commands.editEncounter.mock.calls.map((call) => call[2]);
    expect(retry).toEqual(first);
    expect(changed!.requestId).not.toBe(first!.requestId);
    expect(changed!.scheduledStartAt).toBe("2026-11-09T22:00:00.000Z");
  });

  it("resends what was sent after a lost response, even once the calendar rereads it saved", async () => {
    const commands = fakeCommands();
    commands.editEncounter.mockRejectedValueOnce(new TypeError("Network interrupted"));
    const page = renderLeague(commands, true);

    fireEvent.click(
      await screen.findByRole("button", { name: "Acciones de Atlas FC contra Norte United" }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Editar enfrentamiento" }));
    await screen.findByRole("dialog");
    type("Hora", "22:30");
    type("Motivo", "Cancha ocupada");
    click("Revisar cambios");
    click("Guardar cambios");
    expect(await screen.findByText(/No sabemos si se aplicó/)).toBeTruthy();
    // The first save did land: the reread calendar already shows the new kickoff.
    const first = commands.editEncounter.mock.calls[0]![2];
    page.reread(editedLeague(first!.scheduledStartAt!));
    click("Guardar cambios");

    await waitFor(() => expect(commands.editEncounter).toHaveBeenCalledTimes(2));
    expect(commands.editEncounter.mock.calls[1]![2]).toEqual(first);
    expect(screen.queryByText("Cambia la fecha, la hora o el cruce antes de guardar.")).toBeNull();
  });

  it("closes the dialog and says why an Encounter with a selection cannot change", async () => {
    const commands = fakeCommands();
    commands.editEncounter.mockRejectedValue(
      apiError(409, "scheduling.fixture_encounter_not_editable"),
    );
    renderLeague(commands, true);

    fireEvent.click(
      await screen.findByRole("button", { name: "Acciones de Atlas FC contra Norte United" }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Editar enfrentamiento" }));
    await screen.findByRole("dialog");
    type("Hora", "22:30");
    type("Motivo", "Cancha ocupada");
    click("Revisar cambios");
    click("Guardar cambios");

    expect(await screen.findByText(/ya tiene una selección o un resultado oficial/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("offers a reader neither replacing nor editing", async () => {
    renderLeague(fakeCommands(), false);

    expect((await screen.findAllByRole("link", { name: /Atlas FC/ })).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Regenerar calendario" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Acciones de / })).toBeNull();
  });
});
