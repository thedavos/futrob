// @vitest-environment jsdom
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BILLING_PERMISSION } from "@futrob/billing";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { RESULT_PERMISSION } from "@futrob/results";
import { TEAM_PERMISSION } from "@futrob/teams";
import type { CapabilityState } from "@/context/permissions.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { CommandPaletteDialog, CommandPaletteTrigger } from "./command-palette.tsx";
import {
  buildCommandPaletteResult,
  competitionScopeKey,
  organizationScopeKey,
  type CommandPaletteItem,
  type ScopeAccessMap,
} from "./command-palette-model.ts";
import { WORKSPACE_SELECTION_KIND, type WorkspaceSelection } from "./workspace-selection.ts";
import { buildWorkspaceSelectorModel } from "./workspace-selector-model.ts";

afterEach(cleanup);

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
});
