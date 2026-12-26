// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { CompetitionTeamsView, type CompetitionTeamsViewProps } from "./competition-teams-view.tsx";
import { teamManagementFixture, teamSummaryFixture } from "./competition-teams-view.fixtures.ts";

afterEach(cleanup);

function buildProps(overrides: Partial<CompetitionTeamsViewProps> = {}): CompetitionTeamsViewProps {
  const detail = teamManagementFixture();
  return {
    items: [teamSummaryFixture(detail)],
    detail,
    selectedTeamId: detail.team.id,
    capabilities: {
      manageRoster: false,
      manageRoles: false,
      manageInvitations: false,
      manageExternalClub: false,
      manageEntries: false,
      unavailable: false,
    },
    onSelectTeam: () => undefined,
    onChangeRole: async () => undefined,
    onSetRosterOpen: async () => undefined,
    onCreateInvitation: async () => undefined,
    onSearchClubs: async () => [],
    onConnectClub: async () => undefined,
    onDecideEntry: async () => undefined,
    ...overrides,
  };
}

function renderView(overrides: Partial<CompetitionTeamsViewProps> = {}) {
  const baseProps = buildProps(overrides);
  const view = render(
    <PresentationTestProvider initialLocale="es" persistLocale={async () => undefined}>
      <CompetitionTeamsView {...baseProps} />
    </PresentationTestProvider>,
  );
  return {
    ...view,
    rerenderView(nextOverrides: Partial<CompetitionTeamsViewProps>) {
      view.rerender(
        <PresentationTestProvider initialLocale="es" persistLocale={async () => undefined}>
          <CompetitionTeamsView {...baseProps} {...nextOverrides} />
        </PresentationTestProvider>,
      );
    },
  };
}

describe("CompetitionTeamsView", () => {
  it("renders explicit roster, entry, captaincy and formatted EA club state without granting actions", () => {
    renderView();

    expect(screen.getByRole("heading", { name: "Cuervos FC" })).toBeTruthy();
    expect(screen.getAllByText("Pendiente").length).toBeGreaterThan(0);
    expect(screen.getByText("Cuervos EA · Cross-gen")).toBeTruthy();
    expect(screen.getByText("2/11")).toBeTruthy();
    expect(screen.getByText("Abierta")).toBeTruthy();
    expect(screen.getByText("1 asignado")).toBeTruthy();
    expect(screen.getByText("Dani Capitán")).toBeTruthy();
    expect(screen.getAllByText("PlayStation")[0]).toBeTruthy();
    expect(screen.getAllByText("Sin cuenta EA")[0]).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Invitar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Aprobar" })).toBeNull();
  });

  it("neither shows nor asks for EA clubs when results are typed in", () => {
    const detail = { ...teamManagementFixture(), externalClub: null };
    const capabilities = {
      manageRoster: false,
      manageRoles: false,
      manageInvitations: true,
      manageExternalClub: true,
      manageEntries: false,
      unavailable: false,
    };
    const view = renderView({ detail, capabilities, manualResults: true });

    expect(document.body.textContent).not.toMatch(/\bEA\b/);

    view.rerenderView({ selectedTeamId: null, detail: null, items: [teamSummaryFixture(detail)] });
    expect(screen.getByText("Cuervos FC")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bEA\b/);
  });

  it("keeps the list context in an actionable empty state", () => {
    renderView({ items: [], detail: null, selectedTeamId: null });

    expect(screen.getByText("Sin equipos todavía")).toBeTruthy();
    expect(screen.queryByText("Selecciona un equipo")).toBeNull();
  });

  it("mirrors the console layout while teams load and publishes the announcement after mounting empty", async () => {
    renderView({
      items: [],
      detail: null,
      selectedTeamId: null,
      loadingList: true,
      loadingDetail: true,
    });

    expect(screen.getByRole("main").getAttribute("aria-busy")).toBeNull();
    const status = screen
      .getAllByRole("status")
      .find((node) => node.closest('[aria-busy="true"]') === null);
    expect(status).toBeTruthy();
    expect(status?.textContent).toBe("");

    expect(await screen.findByText("Cargando equipos")).toBe(status);
    expect(status?.isConnected).toBe(true);
    expect(status?.closest('[aria-busy="true"]')).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Selecciona un equipo")).toBeNull();
    expect(screen.queryByText("Sin equipos todavía")).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("allows returning to the mosaic while the requested roster loads", async () => {
    const selections: (string | null)[] = [];
    renderView({ loadingDetail: true, detail: null, onSelectTeam: (id) => selections.push(id) });
    const back = screen.getByRole("button", { name: "Volver a equipos" });
    await userEvent.setup().click(back);
    expect(selections).toEqual([null]);
    expect(screen.queryByText("Selecciona un equipo")).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Jugador" })).toBeTruthy();
    expect(screen.getByRole("main").getAttribute("aria-busy")).toBeNull();
    const status = await screen.findByText("Cargando detalle del equipo");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.closest('[aria-busy="true"]')).toBeNull();
    expect(
      screen.getByRole("button", { name: "Volver a equipos" }).closest('[aria-busy="true"]'),
    ).toBeNull();
    expect(screen.getByRole("table").closest('[aria-busy="true"]')).toBeTruthy();
  });

  it("keeps a live status region mounted outside busy subtrees across list and detail transitions", async () => {
    const detail = teamManagementFixture();
    const { rerenderView } = renderView({
      items: [],
      detail: null,
      selectedTeamId: null,
      loadingList: false,
      loadingDetail: false,
    });

    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");
    expect(status.closest('[aria-busy="true"]')).toBeNull();

    rerenderView({
      items: [],
      detail: null,
      selectedTeamId: null,
      loadingList: true,
      loadingDetail: true,
    });

    expect(status.isConnected).toBe(true);
    expect(await screen.findByText("Cargando equipos")).toBe(status);
    expect(status.closest('[aria-busy="true"]')).toBeNull();
    expect(screen.getByRole("main").getAttribute("aria-busy")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();

    rerenderView({
      items: [teamSummaryFixture(detail)],
      detail: null,
      selectedTeamId: detail.team.id,
      loadingList: false,
      loadingDetail: true,
    });

    expect(status.isConnected).toBe(true);
    expect(await screen.findByText("Cargando detalle del equipo")).toBe(status);
    expect(status.closest('[aria-busy="true"]')).toBeNull();
    expect(
      screen.getByRole("button", { name: "Volver a equipos" }).closest('[aria-busy="true"]'),
    ).toBeNull();
    expect(screen.getByRole("table").closest('[aria-busy="true"]')).toBeTruthy();

    rerenderView({
      items: [teamSummaryFixture(detail)],
      detail,
      selectedTeamId: detail.team.id,
      loadingList: false,
      loadingDetail: false,
    });

    expect(status.isConnected).toBe(true);
    expect(status.textContent).toBe("");
    expect(status.closest('[aria-busy="true"]')).toBeNull();
    expect(screen.getByRole("table").closest('[aria-busy="true"]')).toBeNull();
  });

  it("clears the loading announcement and leaves the error accessible when detail loading fails without data", async () => {
    const detail = teamManagementFixture();
    const { rerenderView } = renderView({
      items: [teamSummaryFixture(detail)],
      detail: null,
      selectedTeamId: detail.team.id,
      loadingList: false,
      loadingDetail: true,
      error: null,
    });

    const status = await screen.findByText("Cargando detalle del equipo");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.closest('[aria-busy="true"]')).toBeNull();

    rerenderView({
      items: [teamSummaryFixture(detail)],
      detail: null,
      selectedTeamId: detail.team.id,
      loadingList: false,
      loadingDetail: false,
      error: {
        message: "No pudimos cargar el equipo. Inténtalo de nuevo.",
      },
    });

    expect(status.isConnected).toBe(true);
    expect(status.textContent).toBe("");
    expect(screen.queryByText("Cargando detalle del equipo")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("button", { name: "Volver a equipos" })).toBeTruthy();
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("No pudimos cargar el equipo. Inténtalo de nuevo.");
  });

  it("exposes management controls only when effective capabilities allow them", () => {
    renderView({
      capabilities: {
        manageRoster: true,
        manageRoles: true,
        manageInvitations: true,
        manageExternalClub: true,
        manageEntries: true,
        unavailable: false,
      },
    });

    expect(screen.getByRole("button", { name: "Invitar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Asociar club" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cerrar plantilla" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aprobar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rechazar" })).toBeTruthy();
  });

  it("shows active issues first and filters teams by status, missing EA club and search query", async () => {
    const user = userEvent.setup();
    const pendingTeam = teamManagementFixture();
    const noClubApproved = {
      ...teamManagementFixture(),
      team: { ...pendingTeam.team, id: "team-2", name: "Halcones Sin Club" },
      entry: { ...pendingTeam.entry, id: "entry-2", teamId: "team-2", status: "approved" as const },
      externalClub: null,
    };

    renderView({
      items: [teamSummaryFixture(pendingTeam), teamSummaryFixture(noClubApproved)],
      detail: null,
      selectedTeamId: null,
    });

    expect(screen.getByText("1 equipo inscrito")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Por resolver/ })).toBeTruthy();
    expect(screen.getAllByText("Sin club EA").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("radio", { name: "Sin club EA 1" }));
    expect(screen.getByRole("button", { name: /Halcones Sin Club/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Cuervos FC/ })).toBeNull();

    const search = screen.getByRole("searchbox", { name: "Buscar equipo o club…" });
    await user.type(search, "halcónes");
    expect(screen.getByRole("button", { name: /Halcones Sin Club/ })).toBeTruthy();
    await user.clear(search);
    await user.type(search, "inexistente");
    expect(screen.getByText("Sin coincidencias para este filtro.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.getByRole("button", { name: /Cuervos FC/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Halcones Sin Club/ })).toBeTruthy();
  });

  it("counts only approved entries as registered and excludes rejected teams from the EA club gap", async () => {
    const user = userEvent.setup();
    const base = teamManagementFixture();
    const approvedWithClub = {
      ...base,
      team: { ...base.team, id: "team-a", name: "Aprobados FC" },
      entry: { ...base.entry, id: "entry-a", teamId: "team-a", status: "approved" as const },
    };
    const pendingNoClub = {
      ...base,
      team: { ...base.team, id: "team-p", name: "Pendientes FC" },
      entry: { ...base.entry, id: "entry-p", teamId: "team-p", status: "pending" as const },
      externalClub: null,
    };
    const rejectedNoClub = {
      ...base,
      team: { ...base.team, id: "team-r", name: "Rechazados FC" },
      entry: { ...base.entry, id: "entry-r", teamId: "team-r", status: "rejected" as const },
      externalClub: null,
    };

    renderView({
      items: [approvedWithClub, pendingNoClub, rejectedNoClub].map((item) =>
        teamSummaryFixture(item),
      ),
      detail: null,
      selectedTeamId: null,
    });

    expect(screen.getByText("1 equipo inscrito")).toBeTruthy();
    expect(screen.getByText("2 jugadores")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Pendientes 1" })).toBeTruthy();
    const nav = within(screen.getByRole("navigation", { name: "Equipos inscritos" }));
    expect(nav.getAllByRole("button")).toHaveLength(3);
    expect(nav.getAllByRole("button")[0]?.textContent).toContain("Pendientes FC");
    expect(nav.getByRole("button", { name: /Rechazados FC/ }).textContent).toContain(
      "Solo lectura",
    );
    expect(screen.getByRole("radio", { name: "Todos 3" })).toBeTruthy();

    await user.click(screen.getByRole("radio", { name: "Sin club EA 1" }));
    expect(screen.getByRole("button", { name: /Pendientes FC/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Rechazados FC/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Aprobados FC/ })).toBeNull();
  });

  it("keeps club search and filter when returning from a roster", async () => {
    const user = userEvent.setup();
    const detail = teamManagementFixture();
    const selections: (string | null)[] = [];
    const { rerenderView } = renderView({
      selectedTeamId: null,
      detail: null,
      onSelectTeam: (id) => selections.push(id),
    });
    await user.click(screen.getByRole("radio", { name: "Pendientes 1" }));
    await user.type(screen.getByRole("searchbox"), "Cuervos EA");
    await user.click(screen.getByRole("button", { name: /Cuervos FC/ }));
    rerenderView({ selectedTeamId: detail.team.id, detail });
    await user.click(screen.getByRole("button", { name: "Volver a equipos" }));
    expect(selections).toEqual([detail.team.id, null]);
    rerenderView({ selectedTeamId: null, detail: null });
    expect(screen.getByRole("searchbox")).toHaveProperty("value", "Cuervos EA");
    expect(screen.getByRole("radio", { name: "Pendientes 1", checked: true })).toBeTruthy();
  });

  it("hides invitations once the entry is rejected", () => {
    const base = teamManagementFixture({ memberCount: 0 });
    const rejected = {
      ...base,
      entry: { ...base.entry, status: "rejected" as const },
      members: [],
    };
    renderView({
      items: [teamSummaryFixture(rejected)],
      detail: rejected,
      selectedTeamId: rejected.team.id,
      capabilities: {
        manageRoster: true,
        manageRoles: true,
        manageInvitations: true,
        manageExternalClub: true,
        manageEntries: true,
        unavailable: false,
      },
    });

    expect(screen.getByText("Inscripción rechazada")).toBeTruthy();
    expect(
      screen.getByText("La inscripción fue rechazada; la plantilla ya no admite nuevos jugadores."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Invitar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Invitar jugador" })).toBeNull();
  });

  it("keeps a rejected entry's roster read-only for staff", () => {
    const base = teamManagementFixture();
    const rejected = { ...base, entry: { ...base.entry, status: "rejected" as const } };
    renderView({
      items: [teamSummaryFixture(rejected)],
      detail: rejected,
      selectedTeamId: rejected.team.id,
      capabilities: {
        manageRoster: true,
        manageRoles: true,
        manageInvitations: true,
        manageExternalClub: true,
        manageEntries: true,
        unavailable: false,
      },
    });

    expect(screen.getByText("Inscripción rechazada")).toBeTruthy();
    expect(rejected.roster.state).toBe("open");
    expect(screen.getByText("Abierta")).toBeTruthy();
    expect(screen.queryByText("Admite invitaciones")).toBeNull();
    expect(screen.getByText("Solo lectura por inscripción rechazada")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Invitar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cerrar plantilla" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Rol de Dani Capitán" })).toBeNull();
    expect(screen.getByText("Dani Capitán")).toBeTruthy();
  });

  it("shows an actionable empty roster state and captaincy warning when a team has no members", () => {
    const emptyDetail = {
      ...teamManagementFixture({ memberCount: 0 }),
      members: [],
    };
    renderView({
      items: [teamSummaryFixture(emptyDetail)],
      detail: emptyDetail,
      selectedTeamId: emptyDetail.team.id,
      capabilities: {
        manageRoster: true,
        manageRoles: true,
        manageInvitations: true,
        manageExternalClub: true,
        manageEntries: true,
        unavailable: false,
      },
    });

    expect(screen.getByText("Sin asignar")).toBeTruthy();
    expect(screen.getByText("Sin jugadores registrados")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Invitar jugador" })).toBeTruthy();
  });

  it("offers an accessible control for the next Team page and notes partial KPI scope", async () => {
    let loads = 0;
    renderView({
      selectedTeamId: null,
      detail: null,
      hasMoreTeams: true,
      onLoadMoreTeams: async () => {
        loads += 1;
      },
    });

    expect(
      screen.getByText("Los contadores y filtros solo incluyen los equipos cargados (1)."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cargar más equipos" }));

    await waitFor(() => expect(loads).toBe(1));
  });

  it("keeps the club query and shows actionable search feedback", async () => {
    renderView({
      capabilities: {
        manageRoster: false,
        manageRoles: false,
        manageInvitations: false,
        manageExternalClub: true,
        manageEntries: false,
        unavailable: false,
      },
      onSearchClubs: async () => {
        throw new Error("network");
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Asociar club" }));
    const input = await screen.findByRole("textbox", { name: "Nombre del club EA" });
    fireEvent.change(input, { target: { value: "Cuervos" } });

    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));

    expect(
      await screen.findByText(
        "No se pudieron buscar clubes. Revisa tu conexión e inténtalo de nuevo.",
      ),
    ).toBeTruthy();
    expect(input).toHaveProperty("value", "Cuervos");
  });

  it("confirms a role change before invoking the action", async () => {
    const user = userEvent.setup();
    const changes: Array<{ membershipId: string; role: string }> = [];
    renderView({
      capabilities: {
        manageRoster: false,
        manageRoles: true,
        manageInvitations: false,
        manageExternalClub: false,
        manageEntries: false,
        unavailable: false,
      },
      onChangeRole: async (membershipId, role) => {
        changes.push({ membershipId, role });
      },
    });

    await user.click(screen.getByRole("combobox", { name: "Rol de Dani Capitán" }));
    await user.click(await screen.findByRole("option", { name: "Jugador" }));

    expect(await screen.findByRole("heading", { name: "Confirmar cambio de rol" })).toBeTruthy();
    expect(changes).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Cambiar rol" }));
    await waitFor(() => expect(changes).toEqual([{ membershipId: "member-1", role: "player" }]));
  });
});
