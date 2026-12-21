import { useRef, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { BILLING_PERMISSION } from "@futrob/billing";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { RESULT_PERMISSION } from "@futrob/results";
import { TEAM_PERMISSION } from "@futrob/teams";
import type { CapabilityState } from "@/context/permissions.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import { CommandPaletteDialog, CommandPaletteTrigger } from "./command-palette.tsx";
import {
  buildCommandPaletteResult,
  competitionScopeKey,
  organizationScopeKey,
  type CommandPaletteResult,
  type ScopeAccessMap,
} from "./command-palette-model.ts";
import { WORKSPACE_SELECTION_KIND } from "./workspace-selection.ts";
import { buildWorkspaceSelectorModel } from "./workspace-selector-model.ts";

const styles = stylex.create({
  stage: {
    minHeight: "24rem",
    padding: "1.5rem",
    backgroundColor: colors.background,
    display: "flex",
    alignItems: "flex-start",
    gap: "1rem",
  },
});

const SAMPLE_MODEL = buildWorkspaceSelectorModel({
  memberships: [
    { organizationId: "org-1", name: "Liga Norte", role: "organizer" },
    { organizationId: "org-2", name: "Asociación Sur", role: "staff" },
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
      name: "Copa Verano",
      accessRole: "captain",
    },
  ],
  associatedClubs: [
    { externalClubId: "10754", name: "Fera Enjaulada", imageUrl: null },
    { externalClubId: "20001", name: "Night Owls", imageUrl: null },
  ],
});

const FULL_ACCESS: ScopeAccessMap = new Map<string, CapabilityState>([
  [
    organizationScopeKey("org-1"),
    {
      status: "ready",
      allowed: new Set([
        ORGANIZATION_PERMISSION.read,
        ORGANIZATION_PERMISSION.auditTrailRead,
        ORGANIZATION_PERMISSION.update,
        COMPETITION_PERMISSION.update,
        BILLING_PERMISSION.read,
      ]),
    },
  ],
  [
    organizationScopeKey("org-2"),
    {
      status: "ready",
      allowed: new Set([ORGANIZATION_PERMISSION.read, COMPETITION_PERMISSION.read]),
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
      status: "ready",
      allowed: new Set([COMPETITION_PERMISSION.read, TEAM_PERMISSION.read]),
    },
  ],
]);

type Scenario = "results" | "loading" | "empty" | "noMatches";

type StoryArgs = {
  readonly locale: Locale;
  readonly scenario: Scenario;
  readonly initialQuery: string;
};

function PaletteStoryFrame({ locale, scenario, initialQuery }: StoryArgs) {
  const [open, setOpen] = useState(true);
  const [query, setQuery] = useState(initialQuery);
  const [lastSelected, setLastSelected] = useState<string | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const t = createTranslator(locale);

  const result: CommandPaletteResult =
    scenario === "empty"
      ? { groups: [], flatItems: [], totalAvailable: 0, isLoadingScopes: false }
      : scenario === "loading"
        ? { groups: [], flatItems: [], totalAvailable: 0, isLoadingScopes: true }
        : buildCommandPaletteResult({
            selection: { kind: WORKSPACE_SELECTION_KIND.personal, externalClubId: "10754" },
            pathname: "/player",
            model: SAMPLE_MODEL,
            activeCapability: { status: "ready", allowed: new Set() },
            scopeAccess: FULL_ACCESS,
            query,
            t,
          });

  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <div {...applyStyles(styles.stage)}>
        <CommandPaletteTrigger
          onOpen={() => {
            returnFocusRef.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            setOpen(true);
          }}
          variant="bar"
        />
        {lastSelected ? <span data-selected-command={lastSelected}>{lastSelected}</span> : null}
        <CommandPaletteDialog
          finalFocus={() => (returnFocusRef.current?.isConnected ? returnFocusRef.current : true)}
          loading={scenario === "loading"}
          onOpenChange={setOpen}
          onQueryChange={setQuery}
          onSelectItem={(item) => {
            setLastSelected(item.label);
            setOpen(false);
          }}
          open={open}
          query={query}
          result={result}
        />
      </div>
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Shell/Command palette",
  parameters: { layout: "fullscreen" },
  args: {
    locale: "es",
    scenario: "results",
    initialQuery: "",
  },
  argTypes: {
    locale: {
      control: "inline-radio",
      options: ["es", "en"],
    },
    scenario: {
      control: "select",
      options: ["results", "loading", "empty", "noMatches"],
    },
    initialQuery: {
      control: "text",
    },
  },
  render: (args) => (
    <PaletteStoryFrame key={`${args.locale}-${args.scenario}-${args.initialQuery}`} {...args} />
  ),
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Playground: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByRole("combobox")).toBeVisible();
    await expect(body.getByText("Liga Norte")).toBeVisible();
    await expect(body.getByText("Apertura 2026")).toBeVisible();
    await expect(body.getByRole("option", { name: /Fera Enjaulada.*Actual/ })).toBeVisible();
  },
};

export const KeyboardNavigation: Story = {
  name: "Keyboard flow",
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const input = await body.findByRole("combobox");
    await userEvent.type(input, "auditoria");
    await expect(await body.findByText("Auditoría")).toBeVisible();
    await userEvent.keyboard("{Enter}");
    await expect(await body.findByText("Auditoría")).toBeVisible();
  },
};

export const ByWorkspace: Story = {
  name: "Matches by workspace",
  args: { initialQuery: "partidos" },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByRole("option", { name: /Mis partidos.*Fera Enjaulada/ }),
    ).toBeVisible();
    await expect(body.getByRole("group", { name: "En competiciones" })).toBeVisible();
  },
};

export const NoMatches: Story = {
  name: "No matches",
  args: {
    scenario: "noMatches",
    initialQuery: "torneo-inexistente",
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByText("Sin coincidencias")).toBeVisible();
  },
};

export const Loading: Story = {
  name: "Loading",
  args: {
    scenario: "loading",
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByRole("status", { name: "Comprobando destinos y permisos…" }),
    ).toBeVisible();
  },
};

export const Empty: Story = {
  name: "Empty",
  args: {
    scenario: "empty",
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByText(
        "Cuando tengas páginas, espacios o acciones disponibles aparecerán aquí.",
      ),
    ).toBeVisible();
  },
};

export const English: Story = {
  name: "English",
  args: {
    locale: "en",
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByRole("combobox")).toBeVisible();
    await expect(body.getByRole("group", { name: "Switch workspace" })).toBeVisible();
    await expect(body.getByRole("button", { name: "Workspaces" })).toBeVisible();
  },
};
