import { useMemo, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CompetitionExploreListingDto } from "@futrob/api-contracts";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  finishedCompetition,
  finishedEncounters,
  overviewActivities,
  overviewCompetition,
  overviewEncounters,
  overviewEntries,
  OVERVIEW_COMPETITION_ID,
  OVERVIEW_NOW,
  OVERVIEW_ORG_ID,
  overviewTeams,
} from "./competition-overview.fixtures.ts";
import type { OverviewSlice } from "./competition-overview-model.ts";
import {
  CompetitionOverviewAccessError,
  CompetitionOverviewMember,
  CompetitionOverviewView,
} from "./competition-overview-page.tsx";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: { default: "1rem", [media.lg]: "2.5rem" },
    paddingBlock: "1.5rem",
  },
  narrow: {
    width: 360,
    paddingInline: "1rem",
  },
});

type Scenario =
  | "ready"
  | "finished"
  | "empty"
  | "loading"
  | "identityLoading"
  | "identityLoadingNoFixture"
  | "countsLoading"
  | "competitionError"
  | "sectionsError"
  | "entriesError"
  | "encountersError"
  | "entriesErrorWithData"
  | "registration"
  | "noPublish"
  | "draft"
  | "member"
  | "accessError";

const retryCalls = { competition: 0, access: 0 };

function ready<T>(data: T): OverviewSlice<T> {
  return { status: "ready", data };
}

function failed(retry: () => void): OverviewSlice<never> {
  return { status: "error", retry };
}

const loading = { status: "loading" } as const;

function OverviewStory({
  locale,
  narrow = false,
  scenario,
}: {
  readonly locale: Locale;
  readonly narrow?: boolean;
  readonly scenario: Scenario;
}) {
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const home = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId",
      component: () => <OverviewBody scenario={scenario} />,
    });
    const setup = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/setup",
      component: () => <p>Configuración</p>,
    });
    const teams = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/teams",
      component: () => <p>Listado de equipos</p>,
    });
    const encounters = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/encounters",
      component: () => <p>Enfrentamientos</p>,
    });
    const encounter = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId",
      component: () => <p>Enfrentamiento</p>,
    });
    const disputes = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/disputes",
      component: () => <p>Disputas</p>,
    });
    const rules = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/rules",
      component: () => <p>Reglamento</p>,
    });
    return createRouter({
      routeTree: rootRoute.addChildren([
        home,
        setup,
        teams,
        encounters,
        encounter,
        disputes,
        rules,
      ]),
      history: createMemoryHistory({
        initialEntries: [`/orgs/${OVERVIEW_ORG_ID}/competitions/${OVERVIEW_COMPETITION_ID}`],
      }),
    });
  }, [scenario]);

  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <div {...applyProps(undefined, undefined, styles.frame, narrow && styles.narrow)}>
        <RouterProvider router={router} />
      </div>
    </I18nProvider>
  );
}

function OverviewBody({ scenario }: { readonly scenario: Scenario }) {
  const [recovered, setRecovered] = useState(false);
  const [listing, setListing] = useState<CompetitionExploreListingDto>("listed");
  if (scenario === "member") return <CompetitionOverviewMember />;
  if (scenario === "accessError") {
    return (
      <CompetitionOverviewAccessError
        onRetry={() => {
          retryCalls.access += 1;
        }}
      />
    );
  }

  const isLoading = scenario === "loading";
  const identityLoading = scenario === "identityLoading";
  const identityLoadingNoFixture = scenario === "identityLoadingNoFixture";
  const isFinished = scenario === "finished";
  const countsLoading = scenario === "countsLoading";
  const sectionsFailed = scenario === "sectionsError";
  const isEmpty = scenario === "empty";
  const entriesFailed =
    !recovered && (scenario === "entriesError" || scenario === "entriesErrorWithData");
  const encountersFailed = !recovered && scenario === "encountersError";
  const competition =
    isLoading || identityLoading || identityLoadingNoFixture
      ? loading
      : scenario === "competitionError"
        ? failed(() => {
            retryCalls.competition += 1;
          })
        : ready(
            scenario === "draft" || scenario === "registration"
              ? { ...overviewCompetition, status: scenario }
              : isFinished
                ? finishedCompetition
                : overviewCompetition,
          );
  const encounters =
    isLoading || countsLoading
      ? loading
      : sectionsFailed || encountersFailed
        ? failed(() => setRecovered(true))
        : ready(
            isEmpty ||
              scenario === "entriesError" ||
              identityLoadingNoFixture ||
              scenario === "draft" ||
              scenario === "registration"
              ? { ...overviewEncounters, encounters: [] }
              : isFinished
                ? finishedEncounters
                : overviewEncounters,
          );
  const entries =
    isLoading || countsLoading
      ? loading
      : sectionsFailed || entriesFailed
        ? failed(() => setRecovered(true))
        : ready(
            isEmpty
              ? []
              : isFinished
                ? overviewEntries.filter((item) => item.status === "approved")
                : overviewEntries,
          );
  const teams = isLoading
    ? loading
    : sectionsFailed
      ? failed(() => undefined)
      : ready(
          isEmpty
            ? []
            : isFinished
              ? overviewTeams.filter((item) => item.entry.status === "approved")
              : overviewTeams,
        );
  const activities = isLoading
    ? loading
    : sectionsFailed
      ? failed(() => undefined)
      : ready(
          isEmpty ||
            isFinished ||
            countsLoading ||
            scenario === "entriesError" ||
            scenario === "encountersError"
            ? { activities: [], nextCursor: null }
            : { activities: overviewActivities, nextCursor: null },
        );

  return (
    <CompetitionOverviewView
      activities={activities}
      competition={competition}
      competitionId={OVERVIEW_COMPETITION_ID}
      encounters={encounters}
      entries={entries}
      exploreListing={
        competition.status === "ready"
          ? { value: listing, saving: false, failed: false, onChange: setListing }
          : null
      }
      lifecycle={
        competition.status === "ready" && scenario !== "noPublish"
          ? {
              name: competition.data.name,
              status: competition.data.status,
              unofficialEncounters:
                encounters.status === "ready"
                  ? encounters.data.encounters.filter((item) => item.status !== "official").length
                  : null,
              pending: false,
              run: async () => undefined,
            }
          : null
      }
      now={OVERVIEW_NOW}
      organizationId={OVERVIEW_ORG_ID}
      organizationSlug="liga-nocturna"
      teams={teams}
    />
  );
}

const meta = {
  title: "Product/Competition/Overview",
  parameters: { layout: "fullscreen" },
  decorators: [
    function WithQueryClient(Story) {
      const [queryClient] = useState(
        () => new QueryClient({ defaultOptions: { queries: { enabled: false } } }),
      );
      return (
        <QueryClientProvider client={queryClient}>
          <Story />
        </QueryClientProvider>
      );
    },
  ],
  args: { scenario: "ready", locale: "es" },
  argTypes: {
    scenario: {
      control: "select",
      options: [
        "ready",
        "finished",
        "empty",
        "loading",
        "identityLoading",
        "identityLoadingNoFixture",
        "countsLoading",
        "competitionError",
        "sectionsError",
        "entriesError",
        "encountersError",
        "entriesErrorWithData",
        "registration",
        "noPublish",
        "draft",
        "member",
        "accessError",
      ] satisfies Scenario[],
    },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  render: (args) => <OverviewStory key={`${args.scenario}-${args.locale}`} {...args} />,
} satisfies Meta<{
  readonly scenario: Scenario;
  readonly locale: Locale;
  readonly narrow?: boolean;
}>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const Ready: Story = {
  name: "Con datos",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByRole("heading", { name: "Liga Nocturna" })).resolves.toBeVisible();
    await expect(canvas.findByText("Publicada")).resolves.toBeVisible();
    await expect(canvas.findByText(/2 de 8 equipos/)).resolves.toBeVisible();
    await expect(canvas.findByText("1/5")).resolves.toBeVisible();
    await expect(canvas.findByText("20%")).resolves.toBeVisible();
    await expect(canvas.findByText("1 inscripción de equipo por revisar")).resolves.toBeVisible();
    await expect(
      canvas.findByText("1 enfrentamiento sin resultado oficial"),
    ).resolves.toBeVisible();
    await expect(canvas.findByText("Resolver disputa")).resolves.toBeVisible();
    // The entry's own open activity does not count it twice.
    await expect(canvas.findByText("3 pendientes")).resolves.toBeVisible();
    await expect(
      canvas.findByRole("link", { name: "Abrir Orion vs Atlas" }),
    ).resolves.toBeVisible();
    await expect(canvas.findByText("Horarios en America/Lima")).resolves.toBeVisible();
    await expect(canvas.findByText("Cuervos Clubs")).resolves.toBeVisible();
    await expect(canvas.findByText("Sin vincular")).resolves.toBeVisible();
    await expect(canvas.findAllByText("Atlas")).resolves.not.toHaveLength(0);
    await expect(canvas.queryByText("Rechazado SC")).toBeNull();
    await expect(canvas.queryByText("Inscrito")).toBeNull();
    const portal = await canvas.findByRole("link", { name: "Ver portal público" });
    await expect(portal.getAttribute("href")).toBe(`/liga-nocturna/${OVERVIEW_COMPETITION_ID}`);
  },
};

export const Finished: Story = {
  name: "Finalizada con oficiales",
  args: { scenario: "finished" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByRole("heading", { name: "Torneo Verano 25" })).resolves.toBeVisible();
    await expect(canvas.findByText("Finalizada")).resolves.toBeVisible();
    await expect(canvas.findByText("3/3")).resolves.toBeVisible();
    await expect(canvas.findByText("100%")).resolves.toBeVisible();
    await expect(canvas.findByText("Todo al día")).resolves.toBeVisible();
    await expect(
      canvas.findByRole("heading", { name: "Últimos oficiales" }),
    ).resolves.toBeVisible();
    await expect(
      canvas.findByText(/Competición finalizada · 3 de 3 enfrentamientos oficiales/),
    ).resolves.toBeVisible();
    const official = await canvas.findByRole("link", {
      name: "Abrir Cóndores FC vs Sporting Quipu",
    });
    await expect(official).toBeVisible();
    // Focusing the row announces its score, not just the Official badge.
    await expect(official).toHaveAccessibleDescription(
      expect.stringContaining("Resultado oficial 2–1"),
    );
    await expect(canvas.findByText("Resultado oficial 2–0 · 1–1")).resolves.toBeInTheDocument();
    // A finished competition no longer uses a plan slot; archiving is the only step left.
    await userEvent.click(await canvas.findByRole("button", { name: "Gestionar" }));
    const popup = within(
      await within(canvasElement.ownerDocument.body).findByRole("dialog", { name: "Gestionar" }),
    );
    await waitFor(() => expect(popup.getByRole("button", { name: "Archivar" })).toBeVisible());
    await expect(popup.queryByRole("button", { name: "Pausar" })).toBeNull();
  },
};

export const HideFromExplore: Story = {
  name: "Ocultar de Explorar",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = await canvas.findByRole("switch", { name: "Mostrar en Explorar" });
    await expect(toggle).toBeChecked();
    await userEvent.click(toggle);
    await expect(toggle).not.toBeChecked();
    await expect(
      canvas.findByText("Oculta de Explorar. Quien tenga el enlace puede seguir viéndola."),
    ).resolves.toBeVisible();
    await userEvent.click(toggle);
    await expect(toggle).toBeChecked();
  },
};

export const Registration: Story = {
  name: "Inscripciones abiertas",
  args: { scenario: "registration" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByText("Mínimo de equipos")).resolves.toBeVisible();
    await expect(canvas.findByText("Máximo de equipos")).resolves.toBeVisible();
    await expect(
      canvas.findByRole("progressbar", { name: /Cupos cubiertos/ }),
    ).resolves.toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Ver portal público" })).toBeNull();
    await userEvent.click(canvas.getByRole("link", { name: "Revisar inscripciones" }));
    await expect(canvas.findByText("Listado de equipos")).resolves.toBeVisible();
  },
};

export const WithoutPublish: Story = {
  name: "Puede editar sin gestionar el estado",
  args: { scenario: "noPublish" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.findByRole("switch", { name: "Mostrar en Explorar" }),
    ).resolves.toBeChecked();
    await userEvent.click(canvas.getByRole("button", { name: "Gestionar" }));
    const popup = within(
      await within(canvasElement.ownerDocument.body).findByRole("dialog", { name: "Gestionar" }),
    );
    await waitFor(() => expect(popup.getByRole("link", { name: "Reglamento" })).toBeVisible());
    await expect(popup.queryByRole("button", { name: "Pausar" })).toBeNull();
    await expect(popup.queryByRole("button", { name: "Finalizar" })).toBeNull();
  },
};

export const OpenEncounter: Story = {
  name: "Abrir un enfrentamiento",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("link", { name: "Abrir Orion vs Atlas" }));
    await expect(canvas.findByText("Enfrentamiento")).resolves.toBeVisible();
  },
};

export const ReadyEnglishNarrow: Story = {
  name: "Con datos · EN 360",
  args: { locale: "en", narrow: true },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByText("Published")).resolves.toBeVisible();
    await expect(canvas.findByText("1 team entry to review")).resolves.toBeVisible();
    await expect(canvas.findAllByText("Upcoming encounters")).resolves.toHaveLength(2);
    await expect(canvas.findByRole("link", { name: "Open Orion vs Atlas" })).resolves.toBeVisible();
  },
};

export const Empty: Story = {
  name: "Sin datos",
  args: { scenario: "empty" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByText("Todo al día")).resolves.toBeVisible();
    await expect(canvas.findByText("Sin enfrentamientos programados")).resolves.toBeVisible();
    await expect(canvas.findByText("Aún no hay equipos")).resolves.toBeVisible();
    const zeros = await canvas.findAllByText("0");
    await expect(zeros).toHaveLength(4);
    await expect(canvas.queryByText("Sin datos")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Gestionar equipos" }));
    await expect(canvas.findByText("Listado de equipos")).resolves.toBeVisible();
  },
};

export const Loading: Story = {
  name: "Cargando",
  args: { scenario: "loading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = await canvas.findByRole("main", { name: "Cargando la competición" });
    await expect(page).toHaveAttribute("aria-busy", "true");
    await expect(
      canvas.getAllByRole("status", { name: "Cargando la competición" }).length,
    ).toBeGreaterThan(0);
    await expect(canvas.findByRole("heading", { name: "Equipos" })).resolves.toBeVisible();
    await expect(canvas.queryByRole("switch")).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Gestionar" })).toBeNull();
    await expect(
      canvas.findByRole("heading", { name: "Próximos enfrentamientos" }),
    ).resolves.toBeVisible();
    await expect(canvas.findByRole("heading", { name: "Pendientes" })).resolves.toBeVisible();

    await expect(canvas.findByText("Equipos aprobados")).resolves.toBeVisible();
    await expect(canvas.findByText("Oficializados")).resolves.toBeVisible();
    await expect(canvas.findAllByText("Próximos enfrentamientos")).resolves.toHaveLength(2);
    await expect(canvas.findByText("Por resolver")).resolves.toBeVisible();
    await expect(canvas.queryByText("0")).toBeNull();
    await expect(canvas.queryByText("Todo al día")).toBeNull();
    await expect(canvas.queryByText("Liga Nocturna")).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Ver portal público" })).toBeNull();
  },
};

export const LoadingNarrow: Story = {
  name: "Cargando · 360",
  args: { scenario: "loading", narrow: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByRole("main")).resolves.toHaveAttribute("aria-busy", "true");
    await expect(canvas.findByRole("heading", { name: "Equipos" })).resolves.toBeVisible();
    await expect(
      canvas.findByRole("heading", { name: "Próximos enfrentamientos" }),
    ).resolves.toBeVisible();
  },
};

export const IdentityLoading: Story = {
  name: "Ficha cargando, equipos listos",
  args: { scenario: "identityLoading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("heading", { name: "Liga Nocturna" })).toBeNull();
    await expect(canvas.findByRole("heading", { name: "Equipos" })).resolves.toBeVisible();
    await expect(canvas.findByText("Cuervos Clubs")).resolves.toBeVisible();
    await expect(canvas.queryByRole("main")).not.toHaveAttribute("aria-busy");
    await expect(canvas.queryByRole("link", { name: "Ver portal público" })).toBeNull();
  },
};

export const IdentityLoadingNoFixture: Story = {
  name: "Ficha cargando sin calendario",
  args: { scenario: "identityLoadingNoFixture" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByText("Cuervos Clubs")).resolves.toBeVisible();
    await expect(
      canvasElement.querySelector("[data-slot='competition-overview-progress']"),
    ).not.toBeNull();
    await expect(canvas.queryByText(/enfrentamientos oficiales/)).toBeNull();
    await expect(canvas.queryByText(/de 8 equipos/)).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Liga Nocturna" })).toBeNull();
  },
};

export const CountsLoading: Story = {
  name: "Pendientes aún cargando",
  args: { scenario: "countsLoading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByRole("heading", { name: "Liga Nocturna" })).resolves.toBeVisible();
    await expect(canvas.findAllByRole("status")).resolves.not.toHaveLength(0);
    await expect(canvas.queryByText("Todo al día")).toBeNull();
    await expect(canvas.queryByText("0")).toBeNull();
  },
};

export const CompetitionError: Story = {
  name: "La competición no carga",
  args: { scenario: "competitionError" },
  play: async ({ canvasElement }) => {
    retryCalls.competition = 0;
    const canvas = within(canvasElement);
    await expect(canvas.findByText("No pudimos cargar la competición.")).resolves.toBeVisible();
    await expect(
      canvas.findByRole("link", { name: "Abrir Orion vs Atlas" }),
    ).resolves.toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Reintentar" }));
    await expect(retryCalls.competition).toBe(1);
  },
};

export const SectionsError: Story = {
  name: "Fallan las secciones",
  args: { scenario: "sectionsError" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByRole("heading", { name: "Liga Nocturna" })).resolves.toBeVisible();
    await expect(
      canvas.findByText("No pudimos cargar los enfrentamientos."),
    ).resolves.toBeVisible();
    await expect(canvas.findByText("No pudimos cargar los equipos.")).resolves.toBeVisible();
    await expect(
      canvas.findByText("No pudimos cargar todas las tareas pendientes."),
    ).resolves.toBeVisible();
    await expect(canvas.findAllByText("Sin datos")).resolves.toHaveLength(4);
    await expect(canvas.queryByRole("status")).toBeNull();
    await expect(canvas.queryByText("Todo al día")).toBeNull();
    await expect(canvas.queryByText("0")).toBeNull();
  },
};

export const Draft: Story = {
  name: "Borrador",
  args: { scenario: "draft" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByText("Borrador")).resolves.toBeVisible();
    // A draft has no public portal yet, so there is nothing to open.
    await expect(canvas.queryByRole("link", { name: "Ver portal público" })).toBeNull();
    const manage = await canvas.findByRole("button", { name: "Gestionar" });
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(manage);
    const trigger = await page.findByRole("button", { name: "Eliminar borrador" });
    await userEvent.click(trigger);
    const dialog = await page.findByRole("alertdialog", { name: "¿Eliminar el borrador?" });
    // The management popover must actually close, even if the alert hides it from AT.
    await waitFor(() => expect(trigger).not.toBeInTheDocument());
    const cancel = within(dialog).getByRole("button", { name: "Cancelar" });
    await waitFor(() => expect(cancel).toBeVisible());
    await waitFor(() => expect(cancel).toHaveFocus());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(manage).toHaveFocus());
    await userEvent.click(canvas.getByRole("link", { name: "Continuar configuración" }));
    await expect(canvas.findByText("Configuración")).resolves.toBeVisible();
  },
};

export const Member: Story = {
  name: "Sin permiso de operador",
  args: { scenario: "member" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.findByRole("heading", { name: "Ya formas parte de la competición" }),
    ).resolves.toBeVisible();
    await expect(canvas.queryByText("Equipos aprobados")).toBeNull();
  },
};

export const AccessError: Story = {
  name: "No se pudo comprobar el acceso",
  args: { scenario: "accessError" },
  play: async ({ canvasElement }) => {
    retryCalls.access = 0;
    const canvas = within(canvasElement);
    await expect(
      canvas.findByText("No pudimos comprobar tu acceso a la competición."),
    ).resolves.toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Reintentar" }));
    await expect(retryCalls.access).toBe(1);
  },
};

export const EntriesError: Story = {
  name: "Inscripciones fallidas con recuperación",
  args: { scenario: "entriesError" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pending = within(await canvas.findByRole("region", { name: "Pendientes" }));
    await expect(
      pending.findByText("No pudimos cargar todas las tareas pendientes."),
    ).resolves.toBeVisible();
    await expect(pending.queryByRole("status")).toBeNull();
    await expect(pending.queryByText("Todo al día")).toBeNull();
    await userEvent.click(pending.getByRole("button", { name: "Reintentar" }));
    await expect(pending.findByText("1 inscripción de equipo por revisar")).resolves.toBeVisible();
    await expect(pending.queryByText("No pudimos cargar todas las tareas pendientes.")).toBeNull();
  },
};

export const EncountersError: Story = {
  name: "Enfrentamientos fallidos con recuperación",
  args: { scenario: "encountersError" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pending = within(await canvas.findByRole("region", { name: "Pendientes" }));
    await expect(
      pending.findByText("No pudimos cargar todas las tareas pendientes."),
    ).resolves.toBeVisible();
    await expect(pending.findByText("1 inscripción de equipo por revisar")).resolves.toBeVisible();
    await expect(pending.queryByRole("status")).toBeNull();
    await userEvent.click(pending.getByRole("button", { name: "Reintentar" }));
    await expect(
      pending.findByText("1 enfrentamiento sin resultado oficial"),
    ).resolves.toBeVisible();
    await expect(pending.queryByText("No pudimos cargar todas las tareas pendientes.")).toBeNull();
  },
};

export const EntriesErrorWithData: Story = {
  name: "Inscripciones fallidas conservan otros pendientes",
  args: { scenario: "entriesErrorWithData" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pending = within(await canvas.findByRole("region", { name: "Pendientes" }));
    await expect(
      pending.findByText("No pudimos cargar todas las tareas pendientes."),
    ).resolves.toBeVisible();
    await expect(pending.findByText("Resolver disputa")).resolves.toBeVisible();
    await expect(
      pending.findByText("1 enfrentamiento sin resultado oficial"),
    ).resolves.toBeVisible();
    // Without the entries list, the open entry activity still leads to Equipos.
    const reviewEntry = await pending.findByRole("link", { name: /Revisar inscripción/ });
    await expect(reviewEntry).toHaveAttribute(
      "href",
      expect.stringMatching(/\/competitions\/[^/]+\/teams$/),
    );
    await expect(pending.queryByRole("status")).toBeNull();
  },
};
