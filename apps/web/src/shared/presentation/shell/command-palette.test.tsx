// @vitest-environment jsdom
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { EffectiveAccessDto } from "@futrob/api-contracts";
import { BILLING_PERMISSION } from "@futrob/billing";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { RESULT_PERMISSION } from "@futrob/results";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import { TEAM_PERMISSION } from "@futrob/teams";
import type { CapabilityState } from "@/context/permissions.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { purgeCachedIdentity } from "@/shared/presentation/query/identity-change.ts";
import {
  CommandPaletteDialog,
  CommandPaletteTrigger,
  useSelectableScopeAccess,
  type SelectableScopeEntry,
} from "./command-palette.tsx";
import {
  buildCommandPaletteResult,
  competitionScopeKey,
  organizationScopeKey,
  type CommandPaletteItem,
  type ScopeAccessMap,
} from "./command-palette-model.ts";
import { workspaceAccessQueryOptions } from "./workspace-access.ts";
import { WORKSPACE_SELECTION_KIND, type WorkspaceSelection } from "./workspace-selection.ts";
import { buildWorkspaceSelectorModel } from "./workspace-selector-model.ts";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const tEs = createTranslator("es");
const tEn = createTranslator("en");

function sampleModel() {
  return buildWorkspaceSelectorModel({
    memberships: [
      { organizationId: "org-1", name: "Liga Norte", role: "organizer" },
      { organizationId: "org-2", name: "Asociación Sur", role: "member" },
    ],
    competitions: [
      {
        competitionId: "comp-1",
        organizationId: "org-1",
        name: "Apertura 2026",
        accessRole: "staff",
      },
      {
        competitionId: "comp-2",
        organizationId: "org-2",
        name: "Copa Revocada",
        accessRole: "player",
      },
    ],
    associatedClubs: [
      { externalClubId: "10754", name: "Fera Enjaulada", imageUrl: null },
      { externalClubId: "20001", name: "Night Owls", imageUrl: null },
    ],
  });
}

describe("buildCommandPaletteResult (EffectiveAccess per scope)", () => {
  it("validates each workspace and sub-page strictly against its own scope permissions", () => {
    const model = sampleModel();
    const selection: WorkspaceSelection = {
      kind: WORKSPACE_SELECTION_KIND.personal,
      externalClubId: "10754",
    };

    const scopeAccess: ScopeAccessMap = new Map<string, CapabilityState>([
      [
        organizationScopeKey("org-1"),
        {
          status: "ready",
          allowed: new Set([
            ORGANIZATION_PERMISSION.read,
            ORGANIZATION_PERMISSION.auditTrailRead,
            COMPETITION_PERMISSION.update,
            BILLING_PERMISSION.read,
          ]),
        },
      ],
      [
        organizationScopeKey("org-2"),
        {
          status: "ready",
          allowed: new Set(), // Denied org read & competition update
        },
      ],
      [
        competitionScopeKey("org-1", "comp-1"),
        {
          status: "ready",
          allowed: new Set([
            COMPETITION_PERMISSION.read,
            COMPETITION_PERMISSION.sanctionsRead,
            RESULT_PERMISSION.resultApprove,
            TEAM_PERMISSION.read,
          ]),
        },
      ],
      [
        competitionScopeKey("org-2", "comp-2"),
        {
          status: "unavailable", // 403 / failed scope must fail closed
        },
      ],
    ]);

    const base = buildCommandPaletteResult({
      selection,
      pathname: "/player",
      model,
      activeCapability: { status: "ready", allowed: new Set() },
      scopeAccess,
      query: "",
      t: tEs,
    });

    const ids = base.flatItems.map((item) => item.id);
    expect(ids).toContain("org:org-1");
    expect(ids).not.toContain("org:org-2");
    expect(ids).toContain("comp:comp-1");
    expect(ids).not.toContain("comp:comp-2");
    expect(ids).toContain("club:10754");
    expect(ids).toContain("action:create-competition");
    expect(base.isLoadingScopes).toBe(false);

    // Searching without diacritics finds permitted cross-scope pages ("Auditoría" in org-1)
    const auditSearch = buildCommandPaletteResult({
      selection,
      pathname: "/player",
      model,
      activeCapability: { status: "ready", allowed: new Set() },
      scopeAccess,
      query: "auditoria",
      t: tEs,
    });
    expect(auditSearch.flatItems.map((item) => item.label)).toContain("Auditoría");
    expect(auditSearch.flatItems.some((item) => item.subtitle === "Liga Norte")).toBe(true);
    expect(auditSearch.flatItems.some((item) => item.subtitle === "Asociación Sur")).toBe(false);

    // Searching for org settings (denied in org-1) must not appear
    const settingsSearch = buildCommandPaletteResult({
      selection,
      pathname: "/player",
      model,
      activeCapability: { status: "ready", allowed: new Set() },
      scopeAccess,
      query: "configuración",
      t: tEs,
    });
    expect(settingsSearch.flatItems).toHaveLength(0);
  });

  it("hides gated workspaces and create-competition while scopes are loading", () => {
    const model = sampleModel();
    const selection: WorkspaceSelection = {
      kind: WORKSPACE_SELECTION_KIND.organization,
      organizationId: "org-1",
      label: "Liga Norte",
    };

    const result = buildCommandPaletteResult({
      selection,
      pathname: "/orgs/org-1",
      model,
      activeCapability: { status: "loading" },
      scopeAccess: new Map(),
      query: "",
      t: tEn,
    });

    expect(result.isLoadingScopes).toBe(true);
    expect(result.flatItems.some((item) => item.group === "pages")).toBe(false);
    expect(result.flatItems.some((item) => item.id === "action:create-competition")).toBe(false);
  });

  it("hides Estadísticas for players without statistics.read and shows it when granted in active and cross scopes", () => {
    const model = buildWorkspaceSelectorModel({
      memberships: [],
      competitions: [
        {
          competitionId: "comp-1",
          organizationId: "org-1",
          name: "Apertura 2026",
          accessRole: "player",
        },
        {
          competitionId: "comp-2",
          organizationId: "org-1",
          name: "Clausura 2026",
          accessRole: "player",
        },
      ],
      associatedClubs: [],
    });

    const activeComp: WorkspaceSelection = {
      kind: WORKSPACE_SELECTION_KIND.competition,
      competitionId: "comp-1",
      organizationId: "org-1",
      label: "Apertura 2026",
    };

    const playerOnlyPerms = new Set([
      COMPETITION_PERMISSION.read,
      COMPETITION_PERMISSION.participantsRead,
    ]);
    const withStatsPerms = new Set([...playerOnlyPerms, STATISTICS_PERMISSION.read]);

    // Active scope without statistics.read: Estadísticas must be hidden.
    const activeDenied = buildCommandPaletteResult({
      selection: activeComp,
      pathname: "/orgs/org-1/competitions/comp-1",
      model,
      activeCapability: { status: "ready", allowed: playerOnlyPerms },
      scopeAccess: new Map([
        [competitionScopeKey("org-1", "comp-2"), { status: "ready", allowed: playerOnlyPerms }],
      ]),
      query: "estadisticas",
      t: tEs,
    });
    expect(activeDenied.flatItems.map((item) => item.label)).not.toContain("Estadísticas");

    // Cross-scope search without statistics.read: Estadísticas must stay hidden.
    const crossDenied = buildCommandPaletteResult({
      selection: { kind: WORKSPACE_SELECTION_KIND.personal },
      pathname: "/player",
      model,
      activeCapability: { status: "ready", allowed: new Set() },
      scopeAccess: new Map([
        [competitionScopeKey("org-1", "comp-1"), { status: "ready", allowed: playerOnlyPerms }],
        [competitionScopeKey("org-1", "comp-2"), { status: "ready", allowed: playerOnlyPerms }],
      ]),
      query: "estadisticas",
      t: tEs,
    });
    expect(crossDenied.flatItems.map((item) => item.label)).not.toContain("Estadísticas");

    // With statistics.read granted: Estadísticas appears in both active scope and cross-scope search.
    const activeAllowed = buildCommandPaletteResult({
      selection: activeComp,
      pathname: "/orgs/org-1/competitions/comp-1",
      model,
      activeCapability: { status: "ready", allowed: withStatsPerms },
      scopeAccess: new Map([
        [competitionScopeKey("org-1", "comp-2"), { status: "ready", allowed: withStatsPerms }],
      ]),
      query: "estadisticas",
      t: tEs,
    });
    const statsLabels = activeAllowed.flatItems.filter((item) => item.label === "Estadísticas");
    expect(statsLabels).toHaveLength(2);
    expect(statsLabels.some((item) => item.subtitle === undefined)).toBe(true);
    expect(statsLabels.some((item) => item.subtitle === "Clausura 2026")).toBe(true);
  });
});

function InteractivePaletteHarness({ onSelect }: { readonly onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const triggerRef = useRef<HTMLElement | null>(null);
  const executedRef = useRef(false);
  const model = sampleModel();
  const scopeAccess: ScopeAccessMap = new Map<string, CapabilityState>([
    [
      organizationScopeKey("org-1"),
      {
        status: "ready",
        allowed: new Set([ORGANIZATION_PERMISSION.read, COMPETITION_PERMISSION.update]),
      },
    ],
    [
      competitionScopeKey("org-1", "comp-1"),
      {
        status: "ready",
        allowed: new Set([COMPETITION_PERMISSION.read]),
      },
    ],
  ]);

  const result = buildCommandPaletteResult({
    selection: { kind: WORKSPACE_SELECTION_KIND.personal, externalClubId: "10754" },
    pathname: "/player",
    model,
    activeCapability: { status: "ready", allowed: new Set() },
    scopeAccess,
    query,
    t: tEs,
  });

  function openFromTrigger() {
    triggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    executedRef.current = false;
    setQuery("");
    setOpen(true);
  }

  return (
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <div>
        <button onClick={openFromTrigger} type="button">
          Control previo
        </button>
        <CommandPaletteTrigger onOpen={openFromTrigger} variant="bar" />
        <CommandPaletteDialog
          finalFocus={() =>
            executedRef.current
              ? false
              : triggerRef.current?.isConnected
                ? triggerRef.current
                : true
          }
          onOpenChange={setOpen}
          onQueryChange={setQuery}
          onSelectItem={(item: CommandPaletteItem) => {
            executedRef.current = true;
            setOpen(false);
            onSelect(item.id);
          }}
          open={open}
          query={query}
          result={result}
        />
      </div>
    </I18nProvider>
  );
}

describe("CommandPaletteDialog interactions", () => {
  it("supports arrow navigation, Enter selection, no-matches recovery, and Escape focus return", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<InteractivePaletteHarness onSelect={onSelect} />);

    const trigger = screen.getByRole("button", { name: /Buscar o ir a/ });
    trigger.focus();
    await user.click(trigger);

    const input = await screen.findByRole("combobox", { name: "Buscar destinos y acciones" });
    expect(document.activeElement).toBe(input);

    const listbox = screen.getByRole("listbox", { name: "Resultados del buscador rápido" });
    const options = within(listbox).getAllByRole("option");
    expect(options[0]?.getAttribute("aria-selected")).toBe("true");

    // ArrowDown moves selection to second item; ArrowUp moves back
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(options[1]?.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(options[0]?.getAttribute("aria-selected")).toBe("true");

    // Filter to a specific destination and press Enter
    await user.type(input, "Apertura");
    const filtered = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.textContent).toContain("Apertura 2026");

    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("comp:comp-1");

    // Reopen from another button, test no matches + Escape focus return
    const previousButton = screen.getByRole("button", { name: "Control previo" });
    previousButton.focus();
    await user.click(previousButton);

    const reopenedInput = await screen.findByRole("combobox");
    await user.type(reopenedInput, "sin-coincidencia-xyz");
    expect(screen.getByText("Sin coincidencias")).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(document.activeElement).toBe(previousButton);
  });

  it("distinguishes personal and permitted competition pages and opens the selected scope", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<InteractivePaletteHarness onSelect={onSelect} />);
    await user.click(screen.getByRole("button", { name: /Buscar o ir a/ }));
    const input = await screen.findByRole("combobox");
    await user.type(input, "partidos");
    expect(screen.queryByRole("group", { name: "Tipo de resultado" })).toBeNull();
    const local = within(screen.getByRole("group", { name: "Mi espacio" }));
    expect(local.getByRole("option", { name: /Mis partidos.*Fera Enjaulada/ })).toBeVisible();
    const other = within(screen.getByRole("group", { name: "En competiciones" }));
    expect(
      other.getByRole("option", { name: /Apertura 2026.*Partidos.*Organizador/ }),
    ).toBeVisible();
    expect(screen.queryByText("Copa Revocada")).toBeNull();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onSelect).toHaveBeenCalledWith("page:comp:comp-1:matches");
  });

  it("filters visible rows, recovers without losing the query and resets on reopen", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<InteractivePaletteHarness onSelect={onSelect} />);
    const trigger = screen.getByRole("button", { name: /Buscar o ir a/ });
    await user.click(trigger);
    const input = await screen.findByRole("combobox");
    const filters = within(screen.getByRole("group", { name: "Tipo de resultado" }));
    await user.click(filters.getByRole("button", { name: "Espacios" }));
    expect(input).toHaveFocus();
    expect(screen.getByRole("option", { name: /Liga Norte/ })).toBeVisible();
    expect(screen.queryByRole("option", { name: /Añadir club/ })).toBeNull();
    await user.keyboard("partidos{Enter}");
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByText("Sin resultados en este filtro")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Ver todos los resultados" }));
    expect(input).toHaveValue("partidos");
    expect(input).toHaveFocus();
    expect(screen.getAllByRole("option")).toHaveLength(2);
    await user.clear(input);
    await user.click(screen.getByRole("button", { name: "Acciones" }));
    await user.keyboard("{End}{Enter}");
    expect(onSelect).toHaveBeenCalledWith("action:add-club");
    await user.click(trigger);
    expect(await screen.findByRole("button", { name: "Todo", pressed: true })).toBeVisible();
    expect(screen.getByRole("option", { name: /Inicio/ })).toBeVisible();
  });

  it("preserves the selected item by ID when async permissions insert items above it", async () => {
    const onSelect = vi.fn();
    const model = sampleModel();

    function AsyncPermissionsHarness({ resolved }: { readonly resolved: boolean }) {
      const scopeAccess: ScopeAccessMap = resolved
        ? new Map<string, CapabilityState>([
            [
              organizationScopeKey("org-1"),
              {
                status: "ready",
                allowed: new Set([ORGANIZATION_PERMISSION.read, COMPETITION_PERMISSION.update]),
              },
            ],
            [
              competitionScopeKey("org-1", "comp-1"),
              { status: "ready", allowed: new Set([COMPETITION_PERMISSION.read]) },
            ],
          ])
        : new Map();

      const result = buildCommandPaletteResult({
        selection: { kind: WORKSPACE_SELECTION_KIND.personal, externalClubId: "10754" },
        pathname: "/player",
        model,
        activeCapability: { status: "ready", allowed: new Set() },
        scopeAccess,
        query: "",
        t: tEs,
      });

      return (
        <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
          <CommandPaletteDialog
            onOpenChange={() => undefined}
            onQueryChange={() => undefined}
            onSelectItem={(item) => onSelect(item.id)}
            open={true}
            query=""
            result={result}
          />
        </I18nProvider>
      );
    }

    const { rerender } = render(<AsyncPermissionsHarness resolved={false} />);
    const input = await screen.findByRole("combobox");

    // Press End while scopes are loading: selects the last option ("Añadir club").
    fireEvent.keyDown(input, { key: "End" });
    const initialOptions = within(screen.getByRole("listbox")).getAllByRole("option");
    const lastOption = initialOptions.at(-1);
    expect(lastOption?.textContent).toContain("Añadir club");
    expect(lastOption?.getAttribute("aria-selected")).toBe("true");

    // Now the batch resolves and inserts organizations, competitions, and "Crear competición" above it.
    rerender(<AsyncPermissionsHarness resolved={true} />);
    const updatedOptions = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(updatedOptions.length).toBeGreaterThan(initialOptions.length);

    // Pressing Enter must still execute "Añadir club", not shift to an earlier row.
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("action:add-club");
  });

  it("clears selection and waits on Enter when the active option disappears after a permission refresh", async () => {
    const onSelect = vi.fn();
    const model = sampleModel();

    function RevokedOptionHarness({
      canCreateCompetition,
    }: {
      readonly canCreateCompetition: boolean;
    }) {
      const scopeAccess: ScopeAccessMap = new Map<string, CapabilityState>([
        [
          organizationScopeKey("org-1"),
          {
            status: "ready",
            allowed: canCreateCompetition
              ? new Set([ORGANIZATION_PERMISSION.read, COMPETITION_PERMISSION.update])
              : new Set([ORGANIZATION_PERMISSION.read]),
          },
        ],
      ]);

      const result = buildCommandPaletteResult({
        selection: { kind: WORKSPACE_SELECTION_KIND.personal, externalClubId: "10754" },
        pathname: "/player",
        model,
        activeCapability: { status: "ready", allowed: new Set() },
        scopeAccess,
        query: "crear",
        t: tEs,
      });

      return (
        <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
          <CommandPaletteDialog
            onOpenChange={() => undefined}
            onQueryChange={() => undefined}
            onSelectItem={(item) => onSelect(item.id)}
            open={true}
            query="crear"
            result={result}
          />
        </I18nProvider>
      );
    }

    const { rerender } = render(<RevokedOptionHarness canCreateCompetition={true} />);
    const input = await screen.findByRole("combobox");

    const beforeOptions = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(beforeOptions.map((option) => option.textContent)).toEqual([
      expect.stringContaining("Crear competición"),
      expect.stringContaining("Crear organización"),
    ]);
    expect(beforeOptions[0]?.getAttribute("aria-selected")).toBe("true");

    // Permissions refresh removes "Crear competición"; selection must clear instead of falling back.
    rerender(<RevokedOptionHarness canCreateCompetition={false} />);
    const afterOptions = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(afterOptions).toHaveLength(1);
    expect(afterOptions[0]?.textContent).toContain("Crear organización");
    expect(afterOptions[0]?.getAttribute("aria-selected")).toBe("false");
    expect(input.getAttribute("aria-activedescendant")).toBeNull();

    // Enter must wait until the user explicitly chooses another option.
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelect).not.toHaveBeenCalled();

    // Selecting with ArrowDown and pressing Enter now executes "Crear organización".
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(afterOptions[0]?.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("action:create-organization");
  });
});

function accessDto(
  scope: {
    readonly organizationId?: string;
    readonly competitionId?: string;
    readonly teamId?: string;
  },
  allowedPermissions: readonly string[],
): EffectiveAccessDto {
  return {
    actorId: "actor-1",
    scope,
    roles: [],
    permissions: allowedPermissions.map((permission) => ({
      permission,
      allowed: true,
      decidedAt: "organization",
    })),
  };
}

describe("useSelectableScopeAccess cache freshness and cancellation", () => {
  const orgScope: SelectableScopeEntry = {
    key: organizationScopeKey("org-1"),
    scope: { organizationId: "org-1" },
  };
  const compScope: SelectableScopeEntry = {
    key: competitionScopeKey("org-1", "comp-1"),
    scope: { organizationId: "org-1", competitionId: "comp-1", teamId: "team-9" },
  };

  function ScopeReader({
    entries,
    open,
  }: {
    readonly entries: readonly SelectableScopeEntry[];
    readonly open: boolean;
  }) {
    const map = useSelectableScopeAccess(entries, open);
    const orgState = map.get(orgScope.key);
    const compState = map.get(compScope.key);
    return (
      <div>
        <span data-testid="org-status">
          {orgState?.status === "ready"
            ? orgState.allowed.has(ORGANIZATION_PERMISSION.read)
              ? "allowed"
              : "denied"
            : (orgState?.status ?? "missing")}
        </span>
        <span data-testid="comp-status">
          {compState?.status === "ready"
            ? compState.allowed.has(COMPETITION_PERMISSION.read)
              ? "allowed"
              : "denied"
            : (compState?.status ?? "missing")}
        </span>
      </div>
    );
  }

  it("reflects a fresher per-scope denial after reopening instead of serving stale batch results", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              accessDto(orgScope.scope, [ORGANIZATION_PERMISSION.read]),
              accessDto(compScope.scope, [COMPETITION_PERMISSION.read]),
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [accessDto(orgScope.scope, [])],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const entries = [orgScope, compScope] as const;
    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <ScopeReader entries={entries} open={true} />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("org-status").textContent).toBe("allowed");
      expect(screen.getByTestId("comp-status").textContent).toBe("allowed");
    });

    // Verify full scope including teamId was sent to batch endpoint.
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      requests: readonly { scope: { teamId?: string } }[];
    };
    expect(firstBody.requests[1]?.scope.teamId).toBe("team-9");

    // Close palette, invalidate org-1 (as revalidateWorkspaceAccess does), and reopen.
    rerender(
      <QueryClientProvider client={queryClient}>
        <ScopeReader entries={entries} open={false} />
      </QueryClientProvider>,
    );
    await queryClient.invalidateQueries({
      queryKey: workspaceAccessQueryOptions(orgScope.scope).queryKey,
      exact: true,
    });

    rerender(
      <QueryClientProvider client={queryClient}>
        <ScopeReader entries={entries} open={true} />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("org-status").textContent).toBe("denied");
    });
  });

  it("unsubscribes when closed and refreshes expired grants with server denials on reopen", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const grantedOrg = accessDto(orgScope.scope, [ORGANIZATION_PERMISSION.read]);
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ results: [grantedOrg] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ results: [accessDto(orgScope.scope, [])] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const entries = [orgScope] as const;
    const orgKey = workspaceAccessQueryOptions(orgScope.scope).queryKey;
    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <ScopeReader entries={entries} open={true} />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("org-status").textContent).toBe("allowed");
    });
    expect(
      queryClient.getQueryCache().find({ queryKey: orgKey, exact: true })?.getObserversCount(),
    ).toBe(1);

    // Closing releases observers so inactive entries are not pinned in cache.
    rerender(
      <QueryClientProvider client={queryClient}>
        <ScopeReader entries={entries} open={false} />
      </QueryClientProvider>,
    );
    expect(
      queryClient.getQueryCache().find({ queryKey: orgKey, exact: true })?.getObserversCount(),
    ).toBe(0);

    // Mark the entry expired past staleTime without explicit invalidation (as if changed in another tab).
    queryClient.setQueryData(orgKey, grantedOrg, { updatedAt: 1 });

    rerender(
      <QueryClientProvider client={queryClient}>
        <ScopeReader entries={entries} open={true} />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("org-status").textContent).toBe("denied");
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("discards an in-flight batch response that resolves after purgeCachedIdentity", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let resolveFirstFetch!: (response: Response) => void;
    let firstSignal: AbortSignal | undefined;

    const fetchMock = vi.fn<typeof fetch>((_input, init) => {
      if (fetchMock.mock.calls.length === 1) {
        firstSignal = init?.signal ?? undefined;
        return new Promise<Response>((resolve) => {
          resolveFirstFetch = resolve;
        });
      }
      // Keep any post-purge refetch pending so only the stale session's response settles.
      return new Promise<Response>(() => undefined);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QueryClientProvider client={queryClient}>
        <ScopeReader entries={[orgScope]} open={true} />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    // Identity changes while the first session's batch is still in flight.
    purgeCachedIdentity(queryClient);
    await waitFor(() => {
      expect(firstSignal?.aborted).toBe(true);
    });

    // Late response from the previous session settles after the purge.
    resolveFirstFetch(
      new Response(
        JSON.stringify({
          results: [accessDto(orgScope.scope, [ORGANIZATION_PERMISSION.read])],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await Promise.resolve();
    await Promise.resolve();

    expect(
      queryClient.getQueryData(workspaceAccessQueryOptions(orgScope.scope).queryKey),
    ).toBeUndefined();
  });
});
