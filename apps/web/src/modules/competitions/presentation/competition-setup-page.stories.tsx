import { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { effectiveAccessQueryKey } from "@/shared/presentation/query/use-effective-permissions.ts";
import {
  ShellActionBarHost,
  ShellActionBarProvider,
} from "@/shared/presentation/shell/shell-action-bar.tsx";
import { configureCompetitionsStory } from "./competitions-story-client.ts";
import { leagueDraft } from "./competition-rules-fixtures.ts";
import { CompetitionSetupPage, type CompetitionSetupStep } from "./competition-setup-page.tsx";

const ORG = "org-1";
const COMPETITION = "competition-1";

const SETUP_PERMISSIONS = [
  COMPETITION_PERMISSION.update,
  COMPETITION_PERMISSION.participantsManage,
  COMPETITION_PERMISSION.publish,
  COMPETITION_PERMISSION.invitationsManage,
] as const;

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: "1.5rem",
    paddingBlock: "1.5rem",
  },
  narrow: {
    width: 390,
    paddingInline: "1rem",
  },
});

const SCENARIO_IDS = ["ready", "loading", "error"] as const;
type ScenarioId = (typeof SCENARIO_IDS)[number];

function seedAccess(queryClient: QueryClient) {
  queryClient.setQueryData(
    effectiveAccessQueryKey({ organizationId: ORG, competitionId: COMPETITION }, [
      ...SETUP_PERMISSIONS,
    ]),
    {
      actorId: "actor-story",
      scope: { organizationId: ORG, competitionId: COMPETITION },
      roles: [],
      permissions: SETUP_PERMISSIONS.map((permission) => ({
        permission,
        allowed: true,
        decidedAt: "organization",
      })),
    },
  );
}

function SetupStoryShell({
  narrow = false,
  scenario,
}: {
  readonly narrow?: boolean;
  readonly scenario: ScenarioId;
}) {
  const client = useMemo(() => {
    configureCompetitionsStory({
      competitionDraft:
        scenario === "loading" ? "pending" : scenario === "error" ? "error" : leagueDraft,
      organizationTeams: { teams: [] },
      organizationParticipants: { [COMPETITION]: { participants: [] } },
    });
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity },
        mutations: { retry: false },
      },
    });
    seedAccess(queryClient);
    return queryClient;
  }, [scenario]);

  return (
    <I18nProvider initialLocale="es">
      <QueryClientProvider client={client}>
        <ShellActionBarProvider>
          <div {...applyProps(undefined, undefined, styles.frame, narrow && styles.narrow)}>
            <SetupBody />
            <ShellActionBarHost />
          </div>
        </ShellActionBarProvider>
      </QueryClientProvider>
    </I18nProvider>
  );
}

function SetupBody() {
  const [step, setStep] = useState<CompetitionSetupStep>("information");
  return (
    <CompetitionSetupPage
      competitionId={COMPETITION}
      currentStep={step}
      onStepChange={setStep}
      organizationId={ORG}
    />
  );
}

const meta = {
  title: "Product/Organizer/Competition setup/Page",
  parameters: { layout: "fullscreen" },
  args: { scenario: "ready", narrow: false },
  argTypes: {
    scenario: { control: "select", options: SCENARIO_IDS },
    narrow: { control: "boolean" },
  },
  render: (args) => <SetupStoryShell key={`${args.scenario}-${String(args.narrow)}`} {...args} />,
} satisfies Meta<{
  readonly scenario: ScenarioId;
  readonly narrow?: boolean;
}>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const CompactNavigation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nav = within(
      await canvas.findByRole("navigation", { name: "Configuración de competición" }),
    );
    const jump = async (name: RegExp) => userEvent.click(nav.getByRole("button", { name }));
    await jump(/Formato/);
    const teams = await canvas.findByLabelText("Equipos previstos");
    await userEvent.clear(teams);
    await userEvent.type(teams, "10");
    await expect(canvas.getAllByText("90")[0]!).toBeVisible();
    await jump(/Participantes/);
    await expect(canvas.getByRole("heading", { name: "Equipos participantes" })).toBeVisible();
    await jump(/Formato/);
    await expect(canvas.getByLabelText("Equipos previstos")).toHaveValue(10);
    await jump(/Revisión/);
    await expect(canvas.getByRole("button", { name: "Publicar competición" })).toBeDisabled();
    await expect(canvas.queryByRole("button", { name: "Continuar" })).toBeNull();
  },
};

export const PendingChanges: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nav = within(
      await canvas.findByRole("navigation", { name: "Configuración de competición" }),
    );
    await userEvent.type(canvas.getByLabelText("Nombre de la competición"), " 2027");
    await userEvent.click(nav.getByRole("button", { name: /Participantes/ }));
    await expect(canvas.getByRole("button", { name: "Abrir inscripciones" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Guardar borrador" })).toBeEnabled();
    await userEvent.click(nav.getByRole("button", { name: /Revisión/ }));
    await expect(canvas.getByText(/Guarda los cambios para actualizar/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Abrir inscripciones" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Editar Información general" }));
    await expect(canvas.getByLabelText("Nombre de la competición")).toHaveValue(
      leagueDraft.competition.name + " 2027",
    );
  },
};
export const Ready: Story = {
  name: "Con datos",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.findByRole("heading", { name: "Configurar competición" }),
    ).resolves.toBeVisible();
    await expect(canvas.findByText("Borrador")).resolves.toBeVisible();
    await expect(
      canvas.findByRole("navigation", { name: "Configuración de competición" }),
    ).resolves.toBeVisible();
    await expect(canvas.findByLabelText("Nombre de la competición")).resolves.toBeVisible();
    await expect(
      canvas.findByRole("heading", { name: "Información general" }),
    ).resolves.toBeVisible();
    await expect(canvas.findByRole("heading", { name: "Identidad visual" })).resolves.toBeVisible();
    await expect(canvas.findByRole("button", { name: "Guardar borrador" })).resolves.toBeVisible();
    await expect(canvas.findByRole("button", { name: "Continuar" })).resolves.toBeVisible();
    await expect(canvas.queryByText("Cargando competición…")).toBeNull();
  },
};

export const Loading: Story = {
  name: "Cargando",
  args: { scenario: "loading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status");
    await waitFor(() => expect(status).toHaveTextContent("Cargando competición…"));
    const main = canvas.getByRole("main");
    await expect(main.getAttribute("aria-busy")).toBe("true");
    await expect(main.contains(status)).toBe(false);
    await expect(canvasElement.querySelector("[data-slot='skeleton']")).not.toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Configurar competición" })).toBeNull();
    await expect(canvas.queryByLabelText("Nombre de la competición")).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Continuar" })).toBeNull();
    await expect(
      canvas.queryByRole("navigation", { name: "Configuración de competición" }),
    ).toBeNull();
  },
};

export const LoadingNarrow: Story = {
  name: "Cargando (estrecho)",
  args: { scenario: "loading" },
  globals: { viewport: { value: "phone390" } },
  parameters: {
    viewport: {
      options: {
        phone390: { name: "Phone 390", styles: { width: "390px", height: "844px" } },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status");
    await waitFor(() => expect(status).toHaveTextContent("Cargando competición…"));
    const main = canvas.getByRole("main");
    await expect(main.contains(status)).toBe(false);
    await expect(main.getAttribute("aria-busy")).toBe("true");
    await expect(canvasElement.querySelector("[data-slot='skeleton']")).not.toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Configurar competición" })).toBeNull();
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const LoadError: Story = {
  name: "Error al cargar",
  args: { scenario: "error" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.findByText("No se pudo cargar el borrador de la competición."),
    ).resolves.toBeVisible();
    await expect(canvas.queryByText("Cargando competición…")).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Configurar competición" })).toBeNull();
  },
};
