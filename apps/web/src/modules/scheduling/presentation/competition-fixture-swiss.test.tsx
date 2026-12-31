// @vitest-environment jsdom

import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fixtureCalendarSearchSchema } from "./fixture-calendar-search.ts";
import { FutrobApiError } from "@futrob/sdk";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CompetitionFixturePageView } from "./competition-fixture-page.tsx";
import { compactSwissFixture } from "./competition-fixture.fixtures.ts";
import { competitionFixturePageState } from "./competition-fixture-state.ts";
import type { FixtureCommands } from "./swiss-fixture-commands.ts";

vi.mock("@/modules/billing/presentation/plan-upsell-alert.tsx", () => ({
  PlanUpsellAlert: ({ code }: { readonly code: string }) => <p>upsell {code}</p>,
}));

const retry = () => undefined;
const apiError = (status: number, code: string) =>
  new FutrobApiError({ status, body: { code, messageKey: `errors.${code}` } });

function fakeCommands() {
  return {
    generate: vi.fn<FixtureCommands["generate"]>(async () => undefined),
    preview: vi.fn<FixtureCommands["preview"]>(),
    editEncounter: vi.fn<FixtureCommands["editEncounter"]>(async () => undefined),
    withdraw: vi.fn<FixtureCommands["withdraw"]>(async () => undefined),
    closeRound: vi.fn<FixtureCommands["closeRound"]>(async () => undefined),
  };
}

async function renderSwiss(options: {
  readonly commands?: FixtureCommands;
  readonly search?: string;
  readonly canManageSwiss?: boolean;
  readonly locale?: "es" | "en";
}) {
  vi.stubGlobal("scrollTo", vi.fn());
  const state = competitionFixturePageState({
    data: compactSwissFixture,
    failed: false,
    refused: false,
    retry,
    canManageSwiss: options.canManageSwiss ?? false,
  });
  const root = createRootRoute({ component: Outlet });
  const route = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/competitions/$competitionId/fixture",
    validateSearch: fixtureCalendarSearchSchema,
    component: () => (
      <CompetitionFixturePageView
        {...(options.commands ? { commands: options.commands } : {})}
        competitionId="competition-1"
        organizationId="org-1"
        state={state}
      />
    ),
  });
  const detail = createRoute({
    getParentRoute: () => root,
    path: "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId",
    component: () => <p>Detalle del partido</p>,
  });
  const history = createMemoryHistory({
    initialEntries: ["/orgs/org-1/competitions/competition-1/fixture" + (options.search ?? "")],
  });
  const router = createRouter({ routeTree: root.addChildren([route, detail]), history });
  render(
    <I18nProvider initialLocale={options.locale ?? "es"} persistLocale={async () => undefined}>
      <RouterProvider router={router} />
    </I18nProvider>,
  );
  await screen.findByRole("group", {
    name: options.locale === "en" ? "Swiss stage" : "Fase suiza",
  });
  return history;
}

async function selectRound(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
  await screen.findByRole("button", { name, pressed: true });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Swiss fixture rows", () => {
  it("shows an unpaired round with what it waits for and its expected date", async () => {
    await renderSwiss({});

    await selectRound("Ronda 3");
    expect(screen.getByText(/^Fecha prevista: /)).toBeTruthy();
    expect(screen.getByText("Se empareja cuando se oficialice la ronda 2")).toBeTruthy();
    await selectRound("Ronda 4");
    expect(screen.getByText("Se empareja cuando se oficialice la ronda 3")).toBeTruthy();
    expect(screen.getByText(/^Fecha prevista: /)).toBeTruthy();
  });

  it("does not link a bye or a closed encounter, which have no Encounter page", async () => {
    await renderSwiss({});

    expect(screen.getByText("Maderas FC descansa").closest("a")).toBeNull();
    await selectRound("Ronda 1");
    expect(screen.getByText("Sur United descansa").closest("a")).toBeNull();
    const closed = screen.getByText("No disputado");
    expect(closed.closest("a")).toBeNull();
    expect(screen.queryByRole("link", { name: /Maderas FC vs/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Sur United vs Descansa/ })).toBeNull();
  });

  it("links a real match and names a withdrawn Team in it", async () => {
    await renderSwiss({});

    expect(screen.getByRole("link", { name: "Abrir Cuervos FC vs Sur United" })).toBeTruthy();
    await selectRound("Ronda 1");
    const withWithdrawn = screen.getByRole("link", {
      name: "Abrir Cuervos FC vs Norte Athletic (Retirado)",
    });
    expect(within(withWithdrawn).getByText("Retirado")).toBeTruthy();
  });

  it("falls back to the current round for a stale selection and restores a previous round on Back", async () => {
    const history = await renderSwiss({
      search: "?focusRound=old-fixture",
      commands: fakeCommands(),
      canManageSwiss: true,
    });
    expect(screen.getByRole("button", { name: "Ronda 2", pressed: true })).toBeTruthy();
    await selectRound("Ronda 1");
    expect(screen.queryByRole("button", { name: "Retirar equipo" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: /Abrir Cuervos FC vs Norte Athletic/ }));
    await screen.findByText("Detalle del partido");
    history.back();
    await screen.findByRole("button", { name: "Ronda 1", pressed: true });
    await selectRound("Ronda 3");
    expect(screen.queryByRole("button", { name: "Cerrar ronda sin resultado" })).toBeNull();
    await selectRound("Ronda 2");
    expect(screen.getByRole("button", { name: "Cerrar ronda sin resultado" })).toBeTruthy();
  });

  it("summarizes progress and withdrawals from the plan", async () => {
    await renderSwiss({});

    expect(screen.getByText("Rondas emparejadas: 2 de 4")).toBeTruthy();
    expect(screen.getByText("Retirados: Norte Athletic")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Fase suiza" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ronda 3" })).toBeTruthy();
  });

  it("reads the same rows in English", async () => {
    await renderSwiss({ locale: "en" });

    expect(screen.getByRole("heading", { name: "Swiss stage" })).toBeTruthy();
    await selectRound("Round 3");
    expect(screen.getByText("Paired once round 2 is official")).toBeTruthy();
    await selectRound("Round 1");
    expect(screen.getByText("Sur United has a bye")).toBeTruthy();
    expect(screen.getByText("Not played")).toBeTruthy();
  });
});

describe("Swiss organizer actions", () => {
  const openClose = () =>
    fireEvent.click(screen.getByRole("button", { name: "Cerrar ronda sin resultado" }));
  const openWithdraw = () =>
    fireEvent.click(screen.getByRole("button", { name: "Retirar equipo" }));
  const reason = (value: string) =>
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value } });
  const confirmClose = () =>
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cierre" }));

  it("offers nothing to an actor who cannot manage the schedule", async () => {
    await renderSwiss({ commands: fakeCommands(), canManageSwiss: false });

    expect(screen.queryByRole("button", { name: "Cerrar ronda sin resultado" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Retirar equipo" })).toBeNull();
  });

  it("offers the actions once, on the round being played", async () => {
    await renderSwiss({ commands: fakeCommands(), canManageSwiss: true });

    const round2 = screen.getByRole("region", { name: "Ronda 2" });
    expect(within(round2).getByRole("button", { name: "Retirar equipo" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Retirar equipo" })).toHaveLength(1);
  });

  it("spells out the consequences before closing and requires a reason", async () => {
    const commands = fakeCommands();
    await renderSwiss({ commands, canManageSwiss: true });

    openClose();
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/se cancela su selección abierta/)).toBeTruthy();
    expect(within(dialog).getByText(/nadie suma puntos/)).toBeTruthy();

    confirmClose();
    expect(await screen.findByText("Escribe el motivo.")).toBeTruthy();
    expect(commands.closeRound).not.toHaveBeenCalled();
  });

  it("closes the current round with the reason and reports it", async () => {
    const commands = fakeCommands();
    const roundId = compactSwissFixture.fixture!.stages[0]!.rounds[1]!.id;
    const history = await renderSwiss({
      commands,
      canManageSwiss: true,
      search: "?focusRound=" + roundId,
    });
    expect(history.location.search).toContain("focusRound");

    openClose();
    await screen.findByRole("alertdialog");
    reason("  Venció el plazo ");
    confirmClose();

    await waitFor(() => expect(commands.closeRound).toHaveBeenCalledTimes(1));
    const [plan, round, body] = commands.closeRound.mock.calls[0]!;
    expect([plan, round, body.reason]).toEqual(["fixture-1", 2, "Venció el plazo"]);
    expect(body.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText("Ronda 2 cerrada sin resultado.")).toBeTruthy();
    await waitFor(() => expect(history.location.search).not.toContain("focusRound"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("replays the same request id on a retry and a new one on a new open", async () => {
    const commands = fakeCommands();
    commands.closeRound.mockRejectedValueOnce(new TypeError("Network interrupted"));
    await renderSwiss({ commands, canManageSwiss: true });

    openClose();
    await screen.findByRole("alertdialog");
    reason("Plazo");
    confirmClose();
    expect(await screen.findByText(/No sabemos si se aplicó/)).toBeTruthy();

    confirmClose();
    await waitFor(() => expect(commands.closeRound).toHaveBeenCalledTimes(2));
    const first = commands.closeRound.mock.calls[0]![2].requestId;
    expect(commands.closeRound.mock.calls[1]![2].requestId).toBe(first);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    openClose();
    await screen.findByRole("alertdialog");
    reason("Plazo");
    confirmClose();
    await waitFor(() => expect(commands.closeRound).toHaveBeenCalledTimes(3));
    expect(commands.closeRound.mock.calls[2]![2].requestId).not.toBe(first);
  });

  it("drops the dialog and explains when the round stopped being current", async () => {
    const commands = fakeCommands();
    commands.closeRound.mockRejectedValue(apiError(409, "scheduling.swiss_round_not_current"));
    await renderSwiss({ commands, canManageSwiss: true });

    openClose();
    await screen.findByRole("alertdialog");
    reason("Plazo");
    confirmClose();

    expect(await screen.findByText(/Esa ronda ya no es la que se está jugando/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("requires a Team and a reason to withdraw, spelling out what the rival gets", async () => {
    const commands = fakeCommands();
    await renderSwiss({ commands, canManageSwiss: true });

    openWithdraw();
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/el rival recibe un descanso/)).toBeTruthy();
    expect(within(dialog).getByText(/se cancela la selección abierta/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Confirmar retirada" }));
    expect(await screen.findByText("Selecciona el equipo.")).toBeTruthy();
    expect(screen.getByText("Escribe el motivo.")).toBeTruthy();
    expect(commands.withdraw).not.toHaveBeenCalled();
  });
});
