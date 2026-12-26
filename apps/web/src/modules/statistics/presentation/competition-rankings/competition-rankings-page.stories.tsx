import { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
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
import type { RankingKindDto } from "@futrob/api-contracts";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  CompetitionRankingsPageView,
  type CompetitionRankingsState,
} from "./competition-rankings-page.tsx";
import {
  rankingNamesCuervosOnlyFixture,
  rankingNamesFixture,
  rankingsFixture,
} from "./competition-rankings.fixtures.ts";
import { manualRankingsFixture } from "../manual-data-source.fixtures.ts";
import { NO_RANKING_NAMES } from "./competition-rankings-view.ts";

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
  | "paginated"
  | "ready"
  | "manual"
  | "namesLoading"
  | "namesPartiallyLoading"
  | "namesRestricted"
  | "namesPartiallyRestricted"
  | "namesFailed"
  | "notComputed"
  | "loading"
  | "forbidden"
  | "notFound"
  | "error"
  | "refreshFailed";

const noop = () => undefined;
const ready = (names: Extract<CompetitionRankingsState, { kind: "ready" }>["names"]) =>
  ({ kind: "ready", data: rankingsFixture, names, refreshRetry: null }) as const;

const STATES: Record<Scenario, CompetitionRankingsState> = {
  paginated: {
    ...ready({ status: "ready", names: rankingNamesFixture, restricted: "none" }),
    data: {
      rankings: rankingsFixture.rankings.map((ranking) => ({
        ...ranking,
        rows:
          ranking.kind === "scorer"
            ? Array.from({ length: 81 }, (_, index) => ({
                ...ranking.rows[0]!,
                playerProfileId: index === 0 ? "profile-lucia" : "other-" + index,
                position: index + 1,
                value: 81 - index,
              }))
            : ranking.rows,
      })),
    },
  },
  ready: ready({ status: "ready", names: rankingNamesFixture, restricted: "none" }),
  manual: {
    ...ready({ status: "ready", names: rankingNamesFixture, restricted: "none" }),
    data: manualRankingsFixture,
  },
  namesLoading: ready({
    status: "loading",
    names: NO_RANKING_NAMES,
    restricted: "none",
    pendingTeams: new Set(["team-cuervos", "team-halcones"]),
  }),
  namesPartiallyLoading: ready({
    status: "loading",
    names: rankingNamesCuervosOnlyFixture,
    restricted: "none",
    pendingTeams: new Set(["team-halcones"]),
  }),
  namesRestricted: ready({ status: "ready", names: NO_RANKING_NAMES, restricted: "all" }),
  namesPartiallyRestricted: ready({
    status: "ready",
    names: rankingNamesCuervosOnlyFixture,
    restricted: "some",
  }),
  namesFailed: ready({
    status: "failed",
    names: rankingNamesFixture,
    restricted: "none",
    pendingTeams: new Set(),
    retry: noop,
  }),
  notComputed: {
    kind: "ready",
    data: { rankings: [] },
    names: { status: "ready", names: rankingNamesFixture, restricted: "none" },
    refreshRetry: null,
  },
  loading: { kind: "loading" },
  forbidden: { kind: "forbidden" },
  notFound: { kind: "not_found" },
  error: { kind: "error", retry: noop },
  refreshFailed: {
    ...ready({ status: "ready", names: rankingNamesFixture, restricted: "none" }),
    refreshRetry: noop,
  },
};

type StoryArgs = {
  readonly scenario: Scenario;
  readonly locale: Locale;
  readonly initialKind?: RankingKindDto;
  readonly narrow?: boolean;
};

function RankingsPage({ initialKind, scenario }: Pick<StoryArgs, "initialKind" | "scenario">) {
  const [kind, setKind] = useState<RankingKindDto>(initialKind ?? "scorer");
  return (
    <CompetitionRankingsPageView
      competitionId="competition-1"
      onRankingKindChange={setKind}
      organizationId="org-1"
      rankingKind={kind}
      state={STATES[scenario]}
    />
  );
}

function RankingsStory({ initialKind, locale, narrow = false, scenario }: StoryArgs) {
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const rankingsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/rankings",
      component: () => <RankingsPage initialKind={initialKind} scenario={scenario} />,
    });
    const competitionRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId",
      component: () => <p>Competición</p>,
    });
    return createRouter({
      routeTree: rootRoute.addChildren([rankingsRoute, competitionRoute]),
      history: createMemoryHistory({
        initialEntries: ["/orgs/org-1/competitions/competition-1/rankings"],
      }),
    });
  }, [initialKind, scenario]);
  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <div {...applyProps(undefined, undefined, styles.frame, narrow && styles.narrow)}>
        <RouterProvider router={router} />
      </div>
    </I18nProvider>
  );
}

const SCENARIOS = [
  "ready",
  "manual",
  "namesLoading",
  "namesPartiallyLoading",
  "namesRestricted",
  "namesPartiallyRestricted",
  "namesFailed",
  "notComputed",
  "loading",
  "forbidden",
  "notFound",
  "error",
  "refreshFailed",
] satisfies Scenario[];

const meta = {
  title: "Product/Competition/Player rankings",
  parameters: { layout: "fullscreen" },
  args: { scenario: "ready", locale: "es" },
  argTypes: {
    scenario: { control: "select", options: SCENARIOS },
    locale: { control: "inline-radio", options: ["es", "en"] },
    initialKind: {
      control: "select",
      options: ["scorer", "assister", "rating", "mvp", "goalkeeper"] satisfies RankingKindDto[],
    },
  },
  render: (args) => (
    <RankingsStory key={`${args.scenario}-${args.locale}-${args.initialKind}`} {...args} />
  ),
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Playground: Story = {};
export const Paginated: Story = { name: "Saltos de página", args: { scenario: "paginated" } };

export const Ready: Story = {
  name: "Goleadores",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole("table", { name: "Ranking de goleadores" });
    await expect(within(table).getByText("Lucía Pérez")).toBeVisible();
    await userEvent.click(canvas.getByText("Cómo se calcula"));
    await expect(canvas.getByText("Más goles en partidos oficiales aprobados.")).toBeVisible();

    await userEvent.click(canvas.getByRole("tab", { name: "Porteros" }));
    await waitFor(async () => {
      const keepers = canvas.getByRole("table", { name: "Ranking de porteros" });
      await expect(within(keepers).getByRole("columnheader", { name: "Paradas" })).toBeVisible();
    });
  },
};

export const RatingEnglishNarrow: Story = {
  name: "Rating · EN 360",
  args: { locale: "en", narrow: true, initialKind: "rating" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("table", { name: "Average rating ranking" });
    // Every kind tab, including the short "Rating" and "MVP", keeps a 44×44 target at 360px.
    for (const tab of canvas.getAllByRole("tab")) {
      const { height, width } = tab.getBoundingClientRect();
      await expect(Math.round(width)).toBeGreaterThanOrEqual(44);
      await expect(Math.round(height)).toBeGreaterThanOrEqual(44);
    }
  },
};

export const Manual: Story = {
  name: "Competición manual",
  args: { scenario: "manual" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("table", { name: "Ranking de goleadores" });
    await userEvent.click(canvas.getByRole("tab", { name: "Porteros" }));
    await expect(await canvas.findByText("Esta competición no lo mide")).toBeVisible();
    await userEvent.click(canvas.getByRole("tab", { name: "Goleadores" }));
  },
};

export const ManualNotMeasuredEnglishNarrow: Story = {
  name: "Competición manual · MVP · EN 360",
  args: { scenario: "manual", locale: "en", narrow: true, initialKind: "mvp" },
  parameters: { a11y: { test: "error" } },
};

export const NobodyQualifies: Story = {
  name: "MVP sin elegibles",
  args: { initialKind: "mvp" },
};

export const NotComputed: Story = { name: "Sin calcular", args: { scenario: "notComputed" } };

export const NamesLoading: Story = { name: "Nombres cargando", args: { scenario: "namesLoading" } };

export const NamesPartiallyLoading: Story = {
  name: "Una plantilla cargando",
  args: { scenario: "namesPartiallyLoading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole("table", { name: "Ranking de goleadores" });
    // Cuervos keeps its names while Halcones' roster and the row without a Team still load.
    await expect(within(table).getByText("Lucía Pérez")).toBeVisible();
    await expect(within(table).getAllByRole("img", { name: "Cargando nombre" })).toHaveLength(2);
  },
};

export const NamesRestricted: Story = {
  name: "Sin acceso a plantillas",
  args: { scenario: "namesRestricted" },
};

export const NamesPartiallyRestricted: Story = {
  name: "Sin acceso a una plantilla",
  args: { scenario: "namesPartiallyRestricted" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole("table", { name: "Ranking de goleadores" });
    await expect(within(table).getByText("Lucía Pérez")).toBeVisible();
    await expect(within(table).getAllByText("Equipo sin nombre visible")).toHaveLength(1);
  },
};

export const NamesFailed: Story = { name: "Nombres con error", args: { scenario: "namesFailed" } };

export const Loading: Story = {
  name: "Cargando",
  args: { scenario: "loading" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status");
    await waitFor(async () => {
      await expect(status).toHaveTextContent("Cargando rankings…");
    });
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    const criterion = canvas.getByText("Más goles en partidos oficiales aprobados.");
    await expect(criterion).toBeVisible();
    await expect(criterion.closest("[aria-busy='true']")).not.toBeNull();
    await expect(canvas.getByText("Jugador")).toBeVisible();
    await expect(canvas.getByText("Goles")).toBeVisible();
    await expect(canvas.queryByRole("table")).toBeNull();
    const table = canvasElement.querySelector("[data-slot='table-container']");
    await expect(table).toHaveAttribute("tabindex", "-1");
    await userEvent.tab();
    await expect(table).not.toHaveFocus();
    await expect(canvas.queryByRole("tab")).toBeNull();
    await expect(canvas.queryByText("Aún no hay rankings")).toBeNull();
    await expect(canvas.queryByText("Lucía Pérez")).toBeNull();
  },
};

export const LoadingNarrow: Story = {
  name: "Cargando · 360",
  args: { scenario: "loading", narrow: true },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status");
    await waitFor(async () => {
      await expect(status).toHaveTextContent("Cargando rankings…");
    });
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    await expect(canvas.getByText("Jugador")).toBeVisible();
    await expect(canvas.queryByRole("table")).toBeNull();
  },
};

export const Forbidden: Story = {
  name: "Sin permiso",
  args: { scenario: "forbidden" },
  parameters: { a11y: { test: "error" } },
};

export const NotFound: Story = { name: "No disponible", args: { scenario: "notFound" } };

export const LoadError: Story = { name: "Error", args: { scenario: "error" } };

export const RefreshFailed: Story = {
  name: "Error al actualizar con datos previos",
  args: { scenario: "refreshFailed" },
};

export const PlayerDetail: Story = {
  name: "Detalle del jugador en todos los rankings",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole("table", { name: "Ranking de goleadores" });
    await userEvent.click(within(table).getByText("Mateo Fernández de la Torre"));
    // Beside the table from `xl`, a dialog on tablets and a bottom sheet on phones: overlays
    // portal to the body.
    const page = within(canvasElement.ownerDocument.body);
    const detail = await waitFor(
      () =>
        page.queryByRole("complementary", { name: "Mateo Fernández de la Torre" }) ??
        page.getByRole("dialog", { name: "Mateo Fernández de la Torre" }),
    );
    // Overlays fade in: wait for the enter transition before checking visibility.
    await waitFor(() => expect(within(detail).getByText("1.º de 2")).toBeVisible());
    // Outside the empty MVP ranking and the goalkeeper ranking.
    await expect(within(detail).getAllByText("No clasifica")).toHaveLength(2);
  },
};

export const PlayerDetailPhone: Story = {
  name: "Detalle del jugador · hoja inferior 360",
  args: { narrow: true },
  globals: { viewport: { value: "phone360" } },
  parameters: {
    viewport: {
      options: { phone360: { name: "Phone 360", styles: { width: "360px", height: "800px" } } },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await within(await canvas.findByRole("table")).findByText("Lucía Pérez"));
    const page = within(canvasElement.ownerDocument.body);
    const sheet = await page.findByRole("dialog", { name: "Lucía Pérez" });
    await waitFor(() => expect(within(sheet).getByText("1.º de 3")).toBeVisible());
  },
};

export const FilteredEmpty: Story = {
  name: "Búsqueda sin coincidencias",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByRole("searchbox", { name: "Buscar jugador" }), "zzz");
    await expect(canvas.getByText("Ningún jugador coincide")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Limpiar filtros" })).toBeVisible();
  },
};
