import { getScrollRestorationKey } from "@/shared/presentation/scroll-restoration.ts";
import {
  PlayerMatchesContext,
  PlayerMatchWindowContext,
  useMatchWindow,
} from "./player-matches-context.ts";
import {
  normalizePlayerMatchesSearch,
  playerMatchesSearchSchema,
} from "./player-matches-search.ts";
import { ProviderMatchDetailView } from "./provider-match-detail-page.tsx";
import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  defaultParseSearch,
  useSearch,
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
  PLAYER_MATCHES_PAGE_NOW,
  recentMatchesReadyFixture,
  withRoster,
  recentProviderMatchFixture,
} from "./player-matches-page.fixtures.ts";
import { PlayerMatchesPage, type PlayerMatchesView } from "./player-matches-page.tsx";
import { PLAYER_MATCHES_VIEWS } from "./player-match-view.ts";
import {
  configurePlayerMatchesStory,
  type PlayerMatchesStoryState,
} from "./player-matches-story-client.ts";

const styles = stylex.create({
  stub: {
    padding: "1.5rem",
    color: colors.mutedForeground,
  },
  frame: {
    display: "flex",
    minHeight: "100svh",
    flexDirection: "column",
    backgroundColor: colors.background,
    paddingInline: "1.5rem",
    paddingBlock: "1.5rem",
  },
});

const STORY_CLUB_ID = "10754";

const SCENARIO_IDS = [
  "paginated",
  "ready",
  "loading",
  "needsClub",
  "needsGameAccount",
  "recentEmpty",
  "olderMatch",
  "allMatches",
  "error",
] as const;

type ScenarioId = (typeof SCENARIO_IDS)[number];

type StoryArgs = {
  readonly scenario: ScenarioId;
  readonly view: PlayerMatchesView;
};

function scenarioState(id: ScenarioId): PlayerMatchesStoryState {
  switch (id) {
    case "paginated":
      return {
        recent: recentMatchesReadyFixture(
          Array.from({ length: 14 }, (_, i) =>
            recentProviderMatchFixture({ id: "provider-" + i, externalMatchId: "match-" + i }),
          ),
        ),
      };
    case "ready":
    case "allMatches":
      return { recent: recentMatchesReadyFixture() };
    case "loading":
      return { recent: "pending" };
    case "needsClub":
      return { recent: { status: "needs_club" } };
    case "needsGameAccount":
      return { recent: { status: "needs_game_account" } };
    case "recentEmpty":
      return { recent: recentMatchesReadyFixture([]) };
    case "olderMatch":
      return {
        recent: recentMatchesReadyFixture([
          recentProviderMatchFixture({
            id: "provider-match-older",
            externalMatchId: "ea-older",
            occurredAt: new Date(2026, 7, 1, 18, 0).toISOString(),
            home: { externalClubId: "44001", name: "Atlético Norte", goals: 1, imageUrl: null },
            appearance: { externalClubId: "44001" },
          }),
        ]),
      };
    case "error":
      return { recent: "error" };
    default: {
      const _exhaustive: never = id;
      return _exhaustive;
    }
  }
}

function hydratePlayerMatchesQueries(client: QueryClient, state: PlayerMatchesStoryState): void {
  if (state.recent !== "pending" && state.recent !== "error") {
    client.setQueryData(queryKeys.gameData.meRecentMatches(STORY_CLUB_ID), state.recent);
  }
}

function PlayerMatchesStoryShell({
  scenario,
  view,
  period,
}: {
  readonly period?: "sample" | "empty";
  readonly scenario: ScenarioId;
  readonly view: PlayerMatchesView;
}) {
  const client = useMemo(() => {
    const next = scenarioState(scenario);
    configurePlayerMatchesStory(next);
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
        mutations: { retry: false },
      },
    });
    hydratePlayerMatchesQueries(queryClient, next);
    return queryClient;
  }, [scenario]);

  const router = useMemo(() => {
    const rootRoute = createRootRoute({
      component: function MatchesLayout() {
        const { from, to, view, sort } = normalizePlayerMatchesSearch(
          playerMatchesSearchSchema.parse(useSearch({ strict: false })),
        );
        const matchWindow = useMatchWindow(JSON.stringify([STORY_CLUB_ID, from, to, view, sort]));
        return (
          <PlayerMatchWindowContext value={matchWindow}>
            <Outlet />
          </PlayerMatchWindowContext>
        );
      },
    });
    const matchesRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player/matches",
      validateSearch: playerMatchesSearchSchema,
      component: function List() {
        const search = normalizePlayerMatchesSearch(matchesRoute.useSearch());
        const navigate = matchesRoute.useNavigate();
        const { club, from, to } = search;
        return (
          <PlayerMatchesContext value={{ club, from, to }}>
            <PlayerMatchesPage
              externalClubId={STORY_CLUB_ID}
              now={PLAYER_MATCHES_PAGE_NOW}
              view={search.view}
              sortOrder={search.sort}
              onViewChange={(next) =>
                void navigate({ search: { ...search, view: next }, replace: true })
              }
              onSortChange={(next) =>
                void navigate({ search: { ...search, sort: next }, replace: true })
              }
            />
          </PlayerMatchesContext>
        );
      },
    });
    const detailRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player/matches/$providerKey/$externalMatchId",
      validateSearch: playerMatchesSearchSchema,
      component: function Detail() {
        const { club, from, to, view, sort } = normalizePlayerMatchesSearch(
          detailRoute.useSearch(),
        );
        const { externalMatchId } = detailRoute.useParams();
        const { recent } = scenarioState(scenario);
        const row =
          recent !== "pending" && recent !== "error" && recent.status === "ready"
            ? recent.matches.find((item) => item.match.provider.externalMatchId === externalMatchId)
            : undefined;
        return (
          <PlayerMatchesContext value={{ club, from, to }}>
            <ProviderMatchDetailView
              view={view}
              sort={sort}
              state={row ? { kind: "ready", detail: withRoster(row, []) } : { kind: "not_found" }}
            />
          </PlayerMatchesContext>
        );
      },
    });
    const gameAccountsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player/game-accounts",
      component: () => (
        <p {...applyProps(undefined, undefined, typography.body, styles.stub)}>
          Datos de juego (stub de Storybook)
        </p>
      ),
    });
    const dates = period === "empty" ? "2026-09-01&to=2026-09-02" : "2026-08-13&to=2026-08-14";
    const initial =
      "/player/matches?view=" +
      view +
      (period ? "&club=" + STORY_CLUB_ID + "&from=" + dates + "&sort=oldest" : "");
    return createRouter({
      scrollRestoration: true,
      getScrollRestorationKey,
      routeTree: rootRoute.addChildren([matchesRoute, detailRoute, gameAccountsRoute]),
      history: createMemoryHistory({ initialEntries: [initial] }),
    });
  }, [scenario, view, period]);

  return (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <div {...applyProps(undefined, undefined, styles.frame)}>
          <RouterProvider router={router} />
        </div>
      </I18nProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Product/Player/Matches/List",
  parameters: { layout: "fullscreen" },
  args: {
    scenario: "ready",
    view: "all",
  },
  argTypes: {
    scenario: {
      control: "select",
      options: [...SCENARIO_IDS],
    },
    view: {
      control: "select",
      options: [...PLAYER_MATCHES_VIEWS],
    },
  },
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Playground: Story = {
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
};

export const Period: Story = {
  render: () => <PlayerMatchesStoryShell scenario="ready" view="all" period="sample" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("2 partidos del club · Jugaste 2")).toBeVisible();
    await expect(canvas.queryByText("Atlético Norte")).toBeNull();
  },
};

export const PeriodReturn: Story = {
  render: () => <PlayerMatchesStoryShell scenario="ready" view="all" period="sample" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("radio", { name: "Liga" }));
    await canvas.findByText("1 partido del club · Jugaste 1");
    await userEvent.click(canvas.getByRole("link", { name: /Fera Enjaulada/ }));
    const back = await canvas.findByRole("link", { name: "Mis partidos" });
    const url = new URL(back.getAttribute("href") ?? "", "https://story.test");
    expect(playerMatchesSearchSchema.parse(defaultParseSearch(url.search))).toEqual({
      club: STORY_CLUB_ID,
      from: "2026-08-13",
      to: "2026-08-14",
      view: "league",
      sort: "oldest",
    });
    await userEvent.click(back);
    await expect(await canvas.findByText("1 partido del club · Jugaste 1")).toBeVisible();
    await userEvent.click(canvas.getByRole("link", { name: "Quitar fechas" }));
    await waitFor(() => expect(canvas.queryByText("Quitar fechas")).toBeNull());
    await expect(canvas.getByRole("radio", { name: "Liga" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  },
};

export const EmptyPeriod: Story = {
  render: () => <PlayerMatchesStoryShell scenario="ready" view="all" period="empty" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Sin partidos para estos filtros")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Quitar fechas" })).toBeVisible();
  },
};

export const Paginated: Story = {
  name: "Cargar más partidos",
  render: () => <PlayerMatchesStoryShell scenario="paginated" view="all" />,
};
export const Ready: Story = {
  name: "Ready",
  args: { scenario: "ready", view: "all" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Mis partidos" })).toBeVisible();
    await expect(canvas.getByRole("region", { name: "Resumen de esta vista" })).toBeVisible();
    await expect(canvas.getByText("V–E–D")).toBeVisible();
    await expect(canvas.getByText("1–1–1")).toBeVisible();
    await expect(canvas.getByText("Rating promedio")).toBeVisible();
    await expect(canvas.getByText("Goles")).toBeVisible();
    await expect(canvas.getByText("Asistencias")).toBeVisible();
    await expect(canvas.getByText("Hoy")).toBeVisible();
    await expect(canvas.getByText("Ayer")).toBeVisible();
    await expect(canvas.getAllByText("Fera Enjaulada")[0]).toBeVisible();
    await expect(canvas.getByTitle("davos282 MVP")).toBeVisible();
    await expect(canvas.getByText("Hat-trick")).toBeVisible();
    await expect(canvasElement.querySelector("[data-match-status='finalized']")).toHaveTextContent(
      "Finalizado",
    );
    await expect(canvasElement.querySelector("[data-match-type='leagueMatch']")).toHaveTextContent(
      "Liga",
    );
    await expect(canvasElement.querySelector("[data-match-type='playoffMatch']")).toHaveTextContent(
      "Playoff",
    );
    await expect(canvasElement.querySelector("[data-match-outcome='win']")).toBeTruthy();
    await expect(canvasElement.querySelector("[data-match-outcome='loss']")).toBeTruthy();
    await expect(canvas.getByRole("radio", { name: "Todos" })).toBeVisible();
    await expect(canvas.getByRole("radio", { name: "Liga" })).toBeVisible();
    await expect(canvas.getByRole("radio", { name: "Playoff" })).toBeVisible();
    await expect(canvas.getByRole("radio", { name: "Amistosos" })).toBeVisible();
    await expect(canvas.getByLabelText("Orden de partidos")).toBeVisible();
    await expect(canvas.getByText("3 partidos")).toBeVisible();
    await expect(canvas.queryByText("Oficial")).toBeNull();
  },
};

export const AllMatches: Story = {
  name: "All matches",
  args: { scenario: "allMatches", view: "all" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Atlético Norte")).toBeVisible();
    await expect(
      canvasElement.querySelector("[data-match-type='friendlyMatch']"),
    ).toHaveTextContent("Amistoso");
    await expect(canvas.getByText("Hoy")).toBeVisible();
    await expect(canvas.getByText("1 de agosto del 2026")).toBeVisible();
    await expect(canvas.getByRole("radio", { name: "Todos" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  },
};

export const League: Story = {
  name: "League",
  args: { scenario: "ready", view: "league" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Fera Enjaulada")).toBeVisible();
    await expect(canvas.getByRole("radio", { name: "Liga" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(canvas.queryByText("Cuervos FC")).toBeNull();
    await expect(canvas.queryByText("Atlético Norte")).toBeNull();
    await expect(canvas.getByText("1–0–0")).toBeVisible();
    await expect(canvasElement.querySelector("[data-match-type]")).toBeNull();
  },
};

export const Playoff: Story = {
  name: "Playoff",
  args: { scenario: "ready", view: "playoff" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Cuervos FC")).toBeVisible();
    await expect(canvas.getByRole("radio", { name: "Playoff" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(canvas.queryByText("Atlético Norte")).toBeNull();
  },
};

export const Friendlies: Story = {
  name: "Friendlies",
  args: { scenario: "ready", view: "friendly" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Atlético Norte")).toBeVisible();
    await expect(canvas.getByRole("radio", { name: "Amistosos" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(canvas.queryByText("Cuervos FC")).toBeNull();
  },
};

export const Loading: Story = {
  name: "Loading",
  args: { scenario: "loading" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("status", { name: "Cargando tus partidos…" }),
    ).toBeVisible();
    await expect(canvas.queryByRole("status", { name: "Cargando partidos oficiales…" })).toBeNull();
  },
};

export const NeedsClub: Story = {
  name: "Needs club",
  args: { scenario: "needsClub" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Asocia tu club de EA")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Añadir club" })).toBeVisible();
    await expect(canvas.queryByText("Aún no hay partidos oficiales")).toBeNull();
  },
};

export const NeedsClubDialog: Story = {
  name: "Needs club / Add club dialog",
  args: { scenario: "needsClub" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Añadir club" }));
    await waitFor(async () => {
      await expect(
        within(document.body).getByRole("heading", { name: "Añadir club" }),
      ).toBeVisible();
    });
  },
};

export const NeedsGameAccount: Story = {
  name: "Needs game account",
  args: { scenario: "needsGameAccount" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Añade una cuenta de juego")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Revisar datos de juego" })).toHaveAttribute(
      "href",
      "/player/game-accounts",
    );
  },
};

export const RecentEmpty: Story = {
  name: "Recent empty",
  args: { scenario: "recentEmpty" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("No hay partidos")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Revisar datos de juego" })).toBeNull();
  },
};

export const OlderMatch: Story = {
  name: "Older match",
  args: { scenario: "olderMatch", view: "all" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Atlético Norte")).toBeVisible();
    await expect(canvas.getByText("1 partido")).toBeVisible();
  },
};

export const ErrorState: Story = {
  name: "Error",
  args: { scenario: "error" },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("No pudimos cargar tus partidos.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(canvas.queryByText("Ganados")).toBeNull();
  },
};

export const Mobile: Story = {
  name: "Mobile",
  args: { scenario: "ready" },
  globals: { viewport: { value: "mobile1" } },
  render: (args) => <PlayerMatchesStoryShell key={`${args.scenario}-${args.view}`} {...args} />,
};
