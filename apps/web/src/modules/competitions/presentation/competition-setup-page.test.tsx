// @vitest-environment jsdom

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { CompetitionDraftDto, UpdateCompetitionDraftRequest } from "@futrob/api-contracts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  ShellActionBarHost,
  ShellActionBarProvider,
} from "@/shared/presentation/shell/shell-action-bar.tsx";
import { leagueDraft } from "./competition-rules-fixtures.ts";
import { CompetitionSetupPage, type CompetitionSetupStep } from "./competition-setup-page.tsx";
import { CompetitionsClientError } from "./competitions-browser-client.ts";

const { getCompetitionDraft, updateCompetitionDraft } = vi.hoisted(() => ({
  getCompetitionDraft: vi.fn(),
  updateCompetitionDraft:
    vi.fn<
      (
        org: string,
        id: string,
        input: UpdateCompetitionDraftRequest,
      ) => Promise<CompetitionDraftDto>
    >(),
}));

vi.mock("./competitions-browser-client.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./competitions-browser-client.ts")>()),
  getCompetitionDraft: () => getCompetitionDraft(),
  listCompetitionParticipants: async () => ({ participants: [] }),
  listOrganizationTeams: async () => ({ teams: [] }),
  updateCompetitionDraft: (org: string, id: string, input: UpdateCompetitionDraftRequest) =>
    updateCompetitionDraft(org, id, input),
}));

vi.mock("@/modules/billing/presentation/plan-upsell-alert.tsx", () => ({
  PlanUpsellAlert: ({ code }: { readonly code: string }) => <p>upsell {code}</p>,
}));

vi.mock("@/shared/presentation/permissions/index.ts", () => ({
  useCapabilities: (_scope: unknown, capabilities: Record<string, unknown>) =>
    Object.fromEntries(Object.keys(capabilities).map((key) => [key, true])),
}));

vi.mock("@/modules/teams/presentation/competition-team-queries.ts", () => ({
  useCompetitionTeamClubNamesQuery: () => ({ data: {}, isPending: false }),
}));

vi.mock("./entry-invitations/use-competition-entry-invitations.tsx", () => ({
  useCompetitionEntryInvitations: () => ({ invite: null, sentInvitations: null, dialog: null }),
}));

function Setup({ initialStep }: Readonly<{ initialStep: CompetitionSetupStep }>) {
  const [step, setStep] = useState(initialStep);
  return (
    <>
      <CompetitionSetupPage
        competitionId="competition-1"
        currentStep={step}
        onStepChange={setStep}
        organizationId="org-1"
      />
      <ShellActionBarHost />
    </>
  );
}

function renderSetup(initialStep: CompetitionSetupStep) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <QueryClientProvider client={queryClient}>
        <ShellActionBarProvider>
          <Setup initialStep={initialStep} />
        </ShellActionBarProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  return queryClient;
}

const currentStep = () => document.querySelector('[aria-current="step"]')?.textContent;

async function continueFromStep() {
  fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));
}

function deferredSave() {
  let settle: { resolve: (draft: CompetitionDraftDto) => void; reject: (error: Error) => void } = {
    resolve: () => {},
    reject: () => {},
  };
  updateCompetitionDraft.mockReturnValue(
    new Promise((resolve, reject) => {
      settle = { resolve, reject };
    }),
  );
  return () => settle;
}

beforeEach(() => {
  getCompetitionDraft.mockReset();
  getCompetitionDraft.mockResolvedValue(leagueDraft);
  updateCompetitionDraft.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("the result source of a draft", () => {
  it("saves manual results with player stats", async () => {
    updateCompetitionDraft.mockReturnValue(new Promise(() => undefined));
    renderSetup("information");

    const manual = await screen.findByRole("radio", { name: "Manual" });
    expect(screen.queryByRole("checkbox", { name: /estadísticas básicas/ })).toBeNull();
    fireEvent.click(manual);
    fireEvent.click(await screen.findByRole("checkbox", { name: /estadísticas básicas/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Guardar borrador" }));
    await waitFor(() =>
      expect(updateCompetitionDraft.mock.lastCall?.[2]).toMatchObject({
        resultSource: "manual",
        manualPlayerStatsEnabled: true,
      }),
    );
  });

  it("goes back to EA without leaving player stats on", async () => {
    getCompetitionDraft.mockResolvedValue({
      ...leagueDraft,
      competition: {
        ...leagueDraft.competition,
        resultSource: "manual",
        manualPlayerStatsEnabled: true,
      },
    });
    updateCompetitionDraft.mockReturnValue(new Promise(() => undefined));
    renderSetup("information");

    fireEvent.click(await screen.findByRole("radio", { name: "Automático (EA Clubs)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Guardar borrador" }));
    await waitFor(() =>
      expect(updateCompetitionDraft.mock.lastCall?.[2]).toMatchObject({
        resultSource: "ea-clubs",
        manualPlayerStatsEnabled: false,
      }),
    );
  });

  it("leaves EA out of the participants of a manual competition", async () => {
    getCompetitionDraft.mockResolvedValue({
      ...leagueDraft,
      competition: { ...leagueDraft.competition, resultSource: "manual" },
    });
    renderSetup("participants");

    expect(await screen.findByText("Participación")).toBeTruthy();
    expect(screen.queryByText("Asociación con EA")).toBeNull();
  });
});

describe("loading the competition setup", () => {
  it("mirrors the wizard layout with a skeleton instead of a plain loading line", async () => {
    getCompetitionDraft.mockReturnValue(new Promise(() => undefined));
    renderSetup("information");

    const status = screen.getByRole("status");
    await waitFor(() => expect(status.textContent).toBe("Cargando competición…"));
    const main = screen.getByRole("main");
    expect(main.getAttribute("aria-busy")).toBe("true");
    expect(main.contains(status)).toBe(false);
    expect(screen.queryByRole("heading", { name: "Configurar competición" })).toBeNull();
    expect(screen.queryByLabelText("Nombre de la competición")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(main.querySelector("[data-slot='skeleton']")).not.toBeNull();
    expect(
      main.querySelectorAll("a, button, input, select, textarea, [tabindex]:not([tabindex='-1'])"),
    ).toHaveLength(0);
  });

  it("announces loading outside the busy region and clears it when the draft arrives", async () => {
    let resolveDraft: (draft: CompetitionDraftDto) => void = () => {};
    getCompetitionDraft.mockReturnValue(
      new Promise((resolve) => {
        resolveDraft = resolve;
      }),
    );
    renderSetup("information");

    const status = screen.getByRole("status");
    await waitFor(() => expect(status.textContent).toBe("Cargando competición…"));
    expect(screen.getByRole("main").contains(status)).toBe(false);

    resolveDraft(leagueDraft);

    await waitFor(() => expect(status.textContent).toBe(""));
    expect(await screen.findByRole("heading", { name: "Configurar competición" })).toBeTruthy();
  });

  it("shows a load error instead of the skeleton", async () => {
    getCompetitionDraft.mockRejectedValue(
      new CompetitionsClientError(404, "competitions.not_found"),
    );
    renderSetup("information");

    expect(
      await screen.findByText("No se pudo cargar el borrador de la competición."),
    ).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Cargando competición…" })).toBeNull();
  });
});

describe("continuing through the competition setup", () => {
  it("shows the plan upsell, not a generic failure, when the plan leaves out the format", async () => {
    updateCompetitionDraft.mockRejectedValue(
      new CompetitionsClientError(402, "competitions.format_not_in_plan"),
    );
    renderSetup("format");

    await continueFromStep();

    expect(await screen.findByText("upsell competitions.format_not_in_plan")).toBeTruthy();
    expect(screen.queryByText(/No se pudo completar la operación/)).toBeNull();
  });

  it("moves from information to format while the draft is still saving", async () => {
    deferredSave();
    renderSetup("information");

    await continueFromStep();

    expect(currentStep()).toContain("Formato");
    expect(screen.getByRole("button", { name: "Continuar" }).hasAttribute("disabled")).toBe(false);
    expect(updateCompetitionDraft).toHaveBeenCalledWith(
      "org-1",
      "competition-1",
      expect.objectContaining({ name: leagueDraft.competition.name, format: "league" }),
    );
  });

  it("stays on rules until the server accepts them", async () => {
    const settle = deferredSave();
    renderSetup("rules");

    await continueFromStep();
    await waitFor(() => expect(updateCompetitionDraft).toHaveBeenCalled());
    expect(currentStep()).toContain("Reglas");
    const waiting = await screen.findByRole("button", { name: "Guardando…" });
    expect(waiting.hasAttribute("disabled")).toBe(true);

    settle().resolve(leagueDraft);

    await waitFor(() => expect(currentStep()).toContain("Participantes"));
  });

  it("lands on participants even if back or save is tried while rules are saving", async () => {
    const settle = deferredSave();
    renderSetup("rules");

    await continueFromStep();
    await screen.findByRole("button", { name: "Guardando…" });
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    expect(currentStep()).toContain("Reglas");
    settle().resolve(leagueDraft);

    await waitFor(() => expect(currentStep()).toContain("Participantes"));
    expect(updateCompetitionDraft).toHaveBeenCalledTimes(1);
  });

  it("keeps the organizer on rules with an error when the server rejects them", async () => {
    const settle = deferredSave();
    renderSetup("rules");

    await continueFromStep();
    await waitFor(() => expect(updateCompetitionDraft).toHaveBeenCalled());
    settle().reject(new Error("competitions.invalid_rules"));

    expect(
      await screen.findByText(
        "No se pudo completar la operación. Revisa los datos e inténtalo de nuevo.",
      ),
    ).toBeTruthy();
    expect(currentStep()).toContain("Reglas");
  });
});

describe("guarding an unsaved competition draft", () => {
  const nameField = () => screen.getByLabelText("Nombre de la competición");

  it("marks edits as unsaved, keeps them when a save fails and clears the mark once saved", async () => {
    renderSetup("information");
    await screen.findByRole("heading", { name: "Configurar competición" });
    expect(screen.queryByText("Cambios sin guardar")).toBeNull();

    fireEvent.change(nameField(), { target: { value: "Liga Renombrada" } });
    expect(await screen.findByText("Cambios sin guardar")).toBeTruthy();

    updateCompetitionDraft.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    expect(
      await screen.findByText(
        "No se pudo completar la operación. Revisa los datos e inténtalo de nuevo.",
      ),
    ).toBeTruthy();
    expect(nameField()).toHaveValue("Liga Renombrada");
    expect(screen.getByText("Cambios sin guardar")).toBeTruthy();

    updateCompetitionDraft.mockResolvedValueOnce({
      ...leagueDraft,
      competition: { ...leagueDraft.competition, name: "Liga Renombrada" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await waitFor(() => expect(screen.queryByText("Cambios sin guardar")).toBeNull());
  });

  it("shows a newer stored draft while the form is untouched, and keeps edits once there are some", async () => {
    const client = renderSetup("information");
    await screen.findByRole("heading", { name: "Configurar competición" });
    const storeName = (name: string) =>
      act(() =>
        client.setQueryData(queryKeys.competitions.draft("org-1", "competition-1"), {
          ...leagueDraft,
          competition: { ...leagueDraft.competition, name },
        }),
      );

    // Saved in another tab: the untouched form follows the stored draft.
    storeName("Liga de Otra Pestaña");
    await waitFor(() => expect(nameField()).toHaveValue("Liga de Otra Pestaña"));
    expect(screen.queryByText("Cambios sin guardar")).toBeNull();

    fireEvent.change(nameField(), { target: { value: "Liga Mía" } });
    storeName("Liga Ajena");
    expect(await screen.findByText("Cambios sin guardar")).toBeTruthy();
    expect(nameField()).toHaveValue("Liga Mía");
  });

  it("keeps a confirmed save when a read that started before it lands afterwards", async () => {
    const client = renderSetup("information");
    await screen.findByRole("heading", { name: "Configurar competición" });
    let resolveRead: (draft: CompetitionDraftDto) => void = () => {};
    getCompetitionDraft.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );
    void client.invalidateQueries({
      queryKey: queryKeys.competitions.draft("org-1", "competition-1"),
    });
    await waitFor(() => expect(getCompetitionDraft).toHaveBeenCalledTimes(2));

    fireEvent.change(nameField(), { target: { value: "Liga Renombrada" } });
    updateCompetitionDraft.mockResolvedValueOnce({
      ...leagueDraft,
      competition: { ...leagueDraft.competition, name: "Liga Renombrada" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await waitFor(() => expect(screen.queryByText("Cambios sin guardar")).toBeNull());

    // The older read arrives after the save was confirmed.
    await act(async () => resolveRead(leagueDraft));

    expect(nameField()).toHaveValue("Liga Renombrada");
    expect(screen.queryByText("Cambios sin guardar")).toBeNull();
    expect(
      client.getQueryData<CompetitionDraftDto>(
        queryKeys.competitions.draft("org-1", "competition-1"),
      )?.competition.name,
    ).toBe("Liga Renombrada");
  });

  it("compares edits with the last save the server accepted", async () => {
    const saves: {
      resolve: (draft: CompetitionDraftDto) => void;
      reject: (error: Error) => void;
    }[] = [];
    updateCompetitionDraft.mockImplementation(
      () => new Promise((resolve, reject) => void saves.push({ resolve, reject })),
    );
    renderSetup("information");
    fireEvent.change(await screen.findByLabelText("Nombre de la competición"), {
      target: { value: "Liga Renombrada" },
    });
    await continueFromStep();
    await waitFor(() => expect(currentStep()).toContain("Formato"));
    await continueFromStep();
    await waitFor(() => expect(currentStep()).toContain("Reglas"));

    // Draft saves run one after another: the second waits for the first.
    await waitFor(() => expect(saves).toHaveLength(1));
    saves[0]!.resolve({
      ...leagueDraft,
      competition: { ...leagueDraft.competition, name: "Liga Renombrada" },
    });
    await waitFor(() => expect(saves).toHaveLength(2));
    saves[1]!.reject(new Error("offline"));
    expect(
      await screen.findByText(
        "No se pudo completar la operación. Revisa los datos e inténtalo de nuevo.",
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    await waitFor(() => expect(currentStep()).toContain("Información"));
    // The server now holds the first save's name, so going back to the original is an edit.
    fireEvent.change(nameField(), { target: { value: leagueDraft.competition.name } });
    expect(await screen.findByText("Cambios sin guardar")).toBeTruthy();
  });

  it("moves between steps freely but asks before leaving the wizard", async () => {
    deferredSave();
    const root = createRootRoute({ component: Outlet });
    const setupRoute = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId/competitions/$competitionId/setup",
      validateSearch: (search: Record<string, unknown>) => ({
        step: (search.step as CompetitionSetupStep | undefined) ?? "information",
      }),
      component: function SetupRoute() {
        const { step } = setupRoute.useSearch();
        const navigate = setupRoute.useNavigate();
        return (
          <>
            <CompetitionSetupPage
              competitionId="competition-1"
              currentStep={step}
              onStepChange={(next) => void navigate({ search: { step: next } })}
              organizationId="org-1"
            />
            <ShellActionBarHost />
          </>
        );
      },
    });
    const orgRoute = createRoute({
      getParentRoute: () => root,
      path: "/orgs/$orgId",
      component: () => <h1>Inicio de organización</h1>,
    });
    const router = createRouter({
      routeTree: root.addChildren([setupRoute, orgRoute]),
      history: createMemoryHistory({
        initialEntries: ["/orgs/org-1/competitions/competition-1/setup"],
      }),
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <QueryClientProvider client={queryClient}>
          <ShellActionBarProvider>
            <RouterProvider router={router} />
          </ShellActionBarProvider>
        </QueryClientProvider>
      </I18nProvider>,
    );

    fireEvent.change(await screen.findByLabelText("Nombre de la competición"), {
      target: { value: "Liga Renombrada" },
    });
    await continueFromStep();
    await waitFor(() => expect(currentStep()).toContain("Formato"));
    expect(screen.queryByRole("alertdialog")).toBeNull();

    void router.navigate({ to: "/orgs/$orgId", params: { orgId: "org-1" } });
    expect(
      await screen.findByRole("alertdialog", { name: "¿Descartar los cambios sin guardar?" }),
    ).toBeTruthy();
    expect(router.state.location.pathname).toBe("/orgs/org-1/competitions/competition-1/setup");
  });
});

describe("confirming format changes with AlertDialog", () => {
  it("keeps format and rules intact when cancelled via Escape or Cancel button, and applies them only on confirm", async () => {
    const confirmSpy = vi.spyOn(globalThis, "confirm");
    const customDraft: CompetitionDraftDto = {
      ...leagueDraft,
      rules: {
        ...leagueDraft.rules,
        regularStage: {
          ...leagueDraft.rules.regularStage!,
          winPoints: 5,
          officialMatchesPerEncounter: 2,
          resolutionMode: "aggregate_score",
        },
        maxRosterSize: 20,
      },
    };
    getCompetitionDraft.mockResolvedValue(customDraft);
    updateCompetitionDraft.mockResolvedValue(customDraft);
    const user = userEvent.setup();

    renderSetup("format");

    const leagueRadio = await screen.findByRole("radio", { name: /Todos contra todos/ });
    const knockoutRadio = screen.getByRole("radio", { name: /Avanza el ganador/ });
    expect(leagueRadio).toHaveAttribute("aria-checked", "true");

    // Attempt format change, then cancel with Escape keyboard key.
    await user.click(knockoutRadio);
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("alertdialog", { name: "Cambiar formato de la competición" }),
    ).toBeVisible();
    expect(
      screen.getByText("Cambiar el formato reemplazará las reglas incompatibles. ¿Continuar?"),
    ).toBeVisible();
    expect(leagueRadio).toHaveAttribute("aria-checked", "true");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(leagueRadio).toHaveAttribute("aria-checked", "true");

    // Attempt again, then cancel via the Cancel button.
    await user.click(knockoutRadio);
    expect(
      await screen.findByRole("alertdialog", { name: "Cambiar formato de la competición" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(leagueRadio).toHaveAttribute("aria-checked", "true");

    // Save draft now to confirm format and custom rules were untouched.
    await user.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await waitFor(() => expect(updateCompetitionDraft).toHaveBeenCalledTimes(1));
    expect(updateCompetitionDraft).toHaveBeenLastCalledWith(
      "org-1",
      "competition-1",
      expect.objectContaining({
        format: "league",
        rules: expect.objectContaining({
          maxRosterSize: 20,
          regularStage: expect.objectContaining({ winPoints: 5, officialMatchesPerEncounter: 2 }),
        }),
      }),
    );

    // Attempt again and confirm the AlertDialog.
    await user.click(knockoutRadio);
    expect(
      await screen.findByRole("alertdialog", { name: "Cambiar formato de la competición" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cambiar formato" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(knockoutRadio).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("button", { name: "Guardar borrador" }));
    await waitFor(() => expect(updateCompetitionDraft).toHaveBeenCalledTimes(2));
    expect(updateCompetitionDraft).toHaveBeenLastCalledWith(
      "org-1",
      "competition-1",
      expect.objectContaining({
        format: "knockout",
        rules: expect.objectContaining({
          regularStage: null,
          maxRosterSize: null,
          knockoutStage: expect.objectContaining({
            officialMatchesPerEncounter: 2,
            resolutionMode: "aggregate_score",
          }),
        }),
      }),
    );
    confirmSpy.mockRestore();
  });
});
