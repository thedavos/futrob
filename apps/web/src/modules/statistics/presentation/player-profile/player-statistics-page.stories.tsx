import { playerMatchesSearchSchema } from "../player-matches-search.ts";
import crest from "@/modules/player-home/presentation/fixtures/cuervos.svg";
import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  defaultParseSearch,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyProps, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  configurePlayerStatisticsStory,
  type PlayerStatisticsStoryState,
} from "../player-matches-story-client.ts";
import {
  gameProfileEmptyEvolutionFixture,
  gameProfileEmptySampleFixture,
  gameProfilePartialFixture,
  gameProfileReadyFixture,
  gameProfileUnavailableRatingFixture,
} from "./player-statistics-page.fixtures.ts";
import { gameProfileQueryFromRange } from "./player-statistics-period.ts";
import { PlayerStatisticsPage } from "./player-statistics-page.tsx";

function ignorePeriodChange(): void {}

const STORY_RANGE = { from: "2026-07-20", to: "2026-08-31" };
const CHARTS_TIMEOUT_MS = 10_000;

async function waitForLazyChartHeadings(canvas: ReturnType<typeof within>): Promise<void> {
  await waitFor(
    () => {
      expect(canvas.getByRole("heading", { name: "Récord" })).toBeVisible();
      expect(canvas.getByRole("heading", { name: "Atributos" })).toBeVisible();
    },
    { timeout: CHARTS_TIMEOUT_MS },
  );
}

const styles = stylex.create({
  stub: {
    padding: "1.5rem",
    color: colors.mutedForeground,
  },
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: "1.5rem",
    paddingBlock: "1.5rem",
  },
});

const SCENARIO_IDS = [
  "plus",
  "ready",
  "loading",
  "error",
  "needsClub",
  "needsGameAccount",
  "empty",
  "partial",
  "emptyEvolution",
  "unavailableRating",
] as const;

type ScenarioId = (typeof SCENARIO_IDS)[number];

type StoryArgs = {
  readonly scenario: ScenarioId;
};

function scenarioState(id: ScenarioId): PlayerStatisticsStoryState {
  switch (id) {
    case "plus":
      return {
        profile: {
          status: "ready",
          profile: gameProfileReadyFixture(),
          insights: {
            status: "ready",
            previous: { rating: 7, goals: 0.4, assists: 0.2, accuracy: 0.79 },
            current: { rating: 7.6, goals: 0.8, assists: 0.6, accuracy: 0.86 },
            roles: [
              { role: "attack", count: 8, rating: 7.5 },
              { role: "midfield", count: 2, rating: 6.5 },
            ],
          },
        },
      };
    case "ready":
      return { profile: { status: "ready", profile: gameProfileReadyFixture() } };
    case "loading":
      return { profile: "pending" };
    case "error":
      return { profile: "error" };
    case "needsClub":
      return { profile: { status: "needs_club" } };
    case "needsGameAccount":
      return { profile: { status: "needs_game_account" } };
    case "empty":
      return { profile: { status: "ready", profile: gameProfileEmptySampleFixture() } };
    case "partial":
      return { profile: { status: "ready", profile: gameProfilePartialFixture() } };
    case "emptyEvolution":
      return { profile: { status: "ready", profile: gameProfileEmptyEvolutionFixture() } };
    case "unavailableRating":
      return { profile: { status: "ready", profile: gameProfileUnavailableRatingFixture() } };
    default: {
      const _exhaustive: never = id;
      return _exhaustive;
    }
  }
}

function hydratePlayerStatisticsQueries(
  client: QueryClient,
  state: PlayerStatisticsStoryState,
): void {
  const active =
    state.profile !== "pending" &&
    state.profile !== "error" &&
    state.profile.status === "ready" &&
    !!state.profile.insights;
  client.setQueryDefaults(queryKeys.billing.playerPlan(), { enabled: false });
  client.setQueryData(queryKeys.billing.playerPlan(), {
    personal: active,
    active,
    eligible: false,
    optedIn: false,
  });
  if (state.profile !== "pending" && state.profile !== "error") {
    const query = gameProfileQueryFromRange({
      externalClubId: "10754",
      range: STORY_RANGE,
      includeInsights: active,
    });
    client.setQueryData(queryKeys.gameData.meGameProfile(query), state.profile);
  }
}

function StoryStub({ label }: { readonly label: string }) {
  return <p {...applyProps(undefined, undefined, typography.body, styles.stub)}>{label}</p>;
}

function PlayerStatisticsStoryShell({
  scenario,
  locale = "es",
}: {
  readonly scenario: ScenarioId;
  readonly locale?: "es" | "en";
}) {
  const client = useMemo(() => {
    const next = scenarioState(scenario);
    configurePlayerStatisticsStory(next);
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
        mutations: { retry: false },
      },
    });
    hydratePlayerStatisticsQueries(queryClient, next);
    return queryClient;
  }, [scenario]);

  const router = useMemo(() => {
    const rootRoute = createRootRoute({
      component: Outlet,
    });
    const statisticsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player/statistics",
      component: () => (
        <PlayerStatisticsPage
          externalClubId="10754"
          identity={
            scenario === "needsClub"
              ? undefined
              : {
                  clubName: "Cuervos FC1",
                  imageUrl: crest,
                  identifier: scenario === "needsGameAccount" ? undefined : "davos282",
                }
          }
          onPeriodChange={ignorePeriodChange}
          period={STORY_RANGE}
        />
      ),
    });
    const workspaceRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player",
      component: () => <StoryStub label="Espacio personal (stub de Storybook)" />,
    });
    const clubsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player/ea-clubs",
      component: () => <StoryStub label="Clubs EA (stub de Storybook)" />,
    });
    const gameAccountsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player/game-accounts",
      component: () => <StoryStub label="Datos de juego (stub de Storybook)" />,
    });
    const matchesRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player/matches",
      component: () => <StoryStub label="Mis partidos (stub de Storybook)" />,
    });
    return createRouter({
      routeTree: rootRoute.addChildren([
        statisticsRoute,
        workspaceRoute,
        clubsRoute,
        gameAccountsRoute,
        matchesRoute,
      ]),
      history: createMemoryHistory({ initialEntries: ["/player/statistics"] }),
    });
  }, [scenario]);

  return (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
        <div {...applyProps(undefined, undefined, styles.frame)}>
          <RouterProvider router={router} />
        </div>
      </I18nProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Product/Player/Statistics/Overview",
  parameters: { layout: "fullscreen" },
  args: {
    scenario: "ready",
  },
  argTypes: {
    scenario: {
      control: "select",
      options: [...SCENARIO_IDS],
    },
  },
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Playground: Story = {
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
};

export const English: Story = {
  render: () => <PlayerStatisticsStoryShell scenario="ready" locale="en" />,
};

function checkMatchLink(canvas: ReturnType<typeof within>) {
  const link = canvas.getByRole("link", { name: "Ver estos partidos" });
  const url = new URL(link.getAttribute("href") ?? "", "https://story.test");
  expect(url.pathname).toBe("/player/matches");
  expect(playerMatchesSearchSchema.parse(defaultParseSearch(url.search))).toEqual({
    club: "10754",
    ...STORY_RANGE,
  });
}

export const Ready: Story = {
  name: "Ready",
  args: { scenario: "ready" },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Mis estadísticas" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "davos282" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Rango de fechas" })).toBeVisible();
    await expect(canvas.getByText("Delantero · Cuervos FC1 · 28 partidos jugados")).toBeVisible();
    expect(
      [
        ...canvas
          .getByRole("region", { name: "Resumen" })
          .querySelectorAll("[data-slot='stat-label']"),
      ].map((label) => label.textContent),
    ).toEqual(["V–E–D", "Rating", "Goles", "Asistencias"]);
    checkMatchLink(canvas);
    await expect(canvas.getByText("16–4–8")).toBeVisible();
    await expect(canvas.getByText(/de victorias/)).toBeVisible();
    await expect(canvas.getByText("11")).toBeVisible();
    await expect(canvas.getByText("0,39 por partido")).toBeVisible();
    await waitForLazyChartHeadings(canvas);
    await expect(canvas.getByText("1 sin resultado")).toBeVisible();
    await expect(canvas.getAllByText("Sin resultado")[0]).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Rating por partido" })).toBeVisible();
    await expect(canvas.queryByRole("tab")).toBeNull();
    // Charts are decorative next to their text values: no SVG node is a tab stop.
    await waitFor(() =>
      expect(
        canvasElement.querySelector("[data-slot='player-chart'] .recharts-pie"),
      ).not.toBeNull(),
    );
    await expect(
      canvasElement.querySelectorAll(
        "[data-slot='player-chart'] svg[tabindex='0'], [data-slot='player-chart'] svg [tabindex='0']",
      ),
    ).toHaveLength(0);
    canvas.getByRole("button", { name: "Rango de fechas" }).focus();
    await userEvent.tab();
    await expect(canvasElement.ownerDocument.activeElement?.closest("svg")).toBeNull();
    await expect(canvas.getByText("16 victorias")).toBeVisible();
    await expect(canvas.getByText("4 empates")).toBeVisible();
    await expect(canvas.getByText("8 derrotas")).toBeVisible();
    await expect(canvas.getByText("Últimos 5 partidos")).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: "Desglose" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Volver al espacio personal" })).toBeNull();
    await expect(canvas.queryByText("Datos parciales")).toBeNull();
  },
};

export const CategoryDetail: Story = {
  name: "Category detail",
  args: { scenario: "ready" },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitForLazyChartHeadings(canvas);
    await expect(canvas.getByRole("heading", { name: "Disciplina · 88" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Pase 68" }));
    await expect(canvas.getByRole("heading", { name: "Pase · 68" })).toBeVisible();
    await expect(canvas.getByText("Éxito de pase")).toBeVisible();
  },
};

export const PartialData: Story = {
  name: "Partial data",
  args: { scenario: "partial" },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "davos282" })).toBeVisible();
    const emptyValues = canvas.getAllByText("Sin datos");
    await expect(emptyValues.length).toBeGreaterThan(0);
    await expect(emptyValues[0]).toHaveAttribute("data-size", "empty");
    await expect(emptyValues[0]).toHaveAttribute("data-tone", "muted");
    await expect(
      canvas.getByText("Algunas métricas no estuvieron disponibles en todos los partidos."),
    ).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: "Desglose" })).toBeNull();
  },
};

export const EmptyEvolution: Story = {
  name: "Empty evolution",
  args: { scenario: "emptyEvolution" },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "davos282" })).toBeVisible();
    await expect(
      await canvas.findByText("Aún no hay partidos para trazar tu rating."),
    ).toBeVisible();
  },
};

export const UnavailableRating: Story = {
  name: "Unavailable rating",
  args: { scenario: "unavailableRating" },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "davos282" })).toBeVisible();
    await expect(await canvas.findByText("Estos partidos no incluyen rating.")).toBeVisible();
    await expect(canvas.queryByRole("tab")).toBeNull();
  },
};

export const Loading: Story = {
  name: "Loading",
  args: { scenario: "loading" },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Cuervos FC1")).toBeVisible();
    await expect(canvas.getByText("Cargando tus estadísticas…")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Mis estadísticas" })).toBeVisible();
    await expect(canvas.queryByText("11")).toBeNull();
  },
};

export const NeedsClub: Story = {
  name: "Needs club",
  args: { scenario: "needsClub" },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Asocia un club para reconocer tus partidos"),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Añadir club" })).toHaveAttribute(
      "href",
      "/player/ea-clubs",
    );
  },
};

export const NeedsGameAccount: Story = {
  name: "Needs game account",
  args: { scenario: "needsGameAccount" },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Registra tu identificador de juego")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Revisar datos de juego" })).toHaveAttribute(
      "href",
      "/player/game-accounts",
    );
  },
};

export const Empty: Story = {
  name: "Empty",
  args: { scenario: "empty" },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Aún no hay apariciones tuyas")).toBeVisible();
    await expect(
      canvas.getByText(
        "Solo vemos los últimos 50 partidos que EA tiene ahora. Si no hay apariciones en el rango, prueba otras fechas.",
      ),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Rango de fechas" })).toBeVisible();
    checkMatchLink(canvas);
  },
};

export const ErrorState: Story = {
  name: "Error",
  args: { scenario: "error" },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("No pudimos cargar tus estadísticas.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(canvas.queryByText("11")).toBeNull();
  },
};

export const Mobile: Story = {
  name: "Mobile",
  args: { scenario: "ready" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
};

export const PlayerPlus: Story = {
  args: { scenario: "plus" },
  render: (args) => <PlayerStatisticsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("table", { name: /Player Plus/ })).toBeVisible();
    await expect(canvas.getByText(/Tu valoración media subió/)).toBeVisible();
  },
};
