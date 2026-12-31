import { personalPendingFixture } from "@/modules/notifications/presentation/activity.fixtures.ts";
import {
  PENDING_ACTIVITY_LIMIT,
  RECENT_ACTIVITY_LIMIT,
} from "@/modules/notifications/presentation/activity-sources.ts";
import {
  playerDataScope,
  recentMatchesKey,
} from "@/modules/statistics/presentation/statistics-queries.ts";
import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import type { GetMyGameProfileResponse, GetMyRecentMatchesResponse } from "@futrob/api-contracts";
import { expect, userEvent, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { configureCompetitionsStory } from "@/modules/competitions/presentation/competitions-story-client.ts";
import {
  configurePlayerMatchesStory,
  configurePlayerStatisticsStory,
} from "@/modules/statistics/presentation/player-matches-story-client.ts";
import { configurePlayerStory } from "@/modules/teams/presentation/player-story-client.ts";
import { playerTeamsFixture } from "@/modules/teams/presentation/player-story-fixtures.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  accessibleCompetitionFixture,
  competitionsMineFixture,
  gameProfileHomeFixture,
  gameProfileHomePartialFixture,
  invitationsEmptyFixture,
  invitationsPendingFixture,
  nextEncounterResponseFixture,
  lastHomeMatchFixture,
  PLAYER_HOME_CLUB_ID,
  playerHomeProfileFixture,
  recentMatchesNoneFixture,
  recentMatchesSomeFixture,
} from "./player-home-page.fixtures.ts";
import { PlayerHomePage } from "./player-home-page.tsx";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: "1.5rem",
    paddingBlock: "1.5rem",
  },
});

const SCENARIO_IDS = [
  "matrix01",
  "matrix02",
  "matrix03",
  "matrix04",
  "matrix05",
  "matrix06",
  "matrix07",
  "matrix08",
  "matrix09",
  "matrix10",
  "matrix11",
  "matrix12",
  "empty",
  "manualOnly",
  "selectClub",
  "invitedWithoutClub",
  "urgentWithoutClub",
  "loadingWithClub",
  "loadingNoClub",
  "partialLoading",
  "refreshing",
  "errorNoData",
  "errorWithCachedData",
  "nextEncounterMissing",
  "singleCompetitionNoFixture",
  "unavailableRating",
  "missed",
  "matchday",
  "recentInvitation",
] as const;

type ScenarioId = (typeof SCENARIO_IDS)[number];

type StoryArgs = {
  readonly scenario: ScenarioId;
};

type QueryOverlay = "refreshing" | "error-cached" | null;

type HomeStoryState = {
  readonly profile: ReturnType<typeof playerHomeProfileFixture> | "pending" | "error";
  readonly nextEncounter: ReturnType<typeof nextEncounterResponseFixture> | "pending" | "error";
  readonly rosterInvitations: ReturnType<typeof invitationsPendingFixture> | "pending" | "error";
  readonly recent: GetMyRecentMatchesResponse | "pending" | "error";
  readonly gameProfile: GetMyGameProfileResponse | "pending" | "error";
  readonly competitions: ReturnType<typeof competitionsMineFixture> | "pending" | "error";
  readonly externalClubId?: string;
  readonly overlay: QueryOverlay;
  readonly pendingMatch?: boolean;
  readonly recentInvitation?: boolean;
};

function completeDashboard(overrides: Partial<HomeStoryState> = {}): HomeStoryState {
  return {
    profile: playerHomeProfileFixture({ linked: true, club: true }),
    nextEncounter: nextEncounterResponseFixture(),
    rosterInvitations: invitationsPendingFixture(),
    recent: recentMatchesSomeFixture(),
    gameProfile: gameProfileHomeFixture(),
    competitions: competitionsMineFixture(),
    externalClubId: PLAYER_HOME_CLUB_ID,
    overlay: null,
    ...overrides,
  };
}

function scenarioState(id: ScenarioId): HomeStoryState {
  switch (id) {
    case "matrix01":
      return completeDashboard({ pendingMatch: true });
    case "recentInvitation":
      return completeDashboard({ recentInvitation: true });
    case "matrix02":
      return completeDashboard({ rosterInvitations: invitationsEmptyFixture() });
    case "matrix03":
      return completeDashboard({
        competitions: competitionsMineFixture([]),
        nextEncounter: nextEncounterResponseFixture(null),
      });
    case "matrix04":
      return completeDashboard({
        competitions: competitionsMineFixture([]),
        nextEncounter: nextEncounterResponseFixture(null),
        rosterInvitations: invitationsEmptyFixture(),
      });
    case "matrix05":
      return completeDashboard({ recent: recentMatchesNoneFixture() });
    case "matrix06":
      return completeDashboard({
        recent: recentMatchesNoneFixture(),
        rosterInvitations: invitationsEmptyFixture(),
      });
    case "matrix07":
      return completeDashboard({
        recent: recentMatchesNoneFixture(),
        competitions: competitionsMineFixture([]),
        nextEncounter: nextEncounterResponseFixture(null),
      });
    case "matrix08":
      return completeDashboard({
        recent: recentMatchesNoneFixture(),
        competitions: competitionsMineFixture([]),
        nextEncounter: nextEncounterResponseFixture(null),
        rosterInvitations: invitationsEmptyFixture(),
      });
    case "matrix09":
      return completeDashboard({
        profile: playerHomeProfileFixture({ linked: false, club: true }),
        recent: { status: "needs_game_account" },
        gameProfile: { status: "needs_game_account" },
      });
    case "matrix10":
      return completeDashboard({
        profile: playerHomeProfileFixture({ linked: false, club: true }),
        recent: { status: "needs_game_account" },
        gameProfile: { status: "needs_game_account" },
        rosterInvitations: invitationsEmptyFixture(),
      });
    case "matrix11":
      return completeDashboard({
        profile: playerHomeProfileFixture({ linked: false, club: true }),
        recent: { status: "needs_game_account" },
        gameProfile: { status: "needs_game_account" },
        competitions: competitionsMineFixture([]),
        nextEncounter: nextEncounterResponseFixture(null),
      });
    case "matrix12":
      return completeDashboard({
        profile: playerHomeProfileFixture({ linked: false, club: true }),
        recent: { status: "needs_game_account" },
        gameProfile: { status: "needs_game_account" },
        competitions: competitionsMineFixture([]),
        nextEncounter: nextEncounterResponseFixture(null),
        rosterInvitations: invitationsEmptyFixture(),
      });
    case "empty":
      return {
        profile: playerHomeProfileFixture({ linked: false, club: false }),
        nextEncounter: nextEncounterResponseFixture(null),
        rosterInvitations: invitationsEmptyFixture(),
        recent: { status: "needs_club" },
        gameProfile: { status: "needs_club" },
        competitions: competitionsMineFixture([]),
        overlay: null,
      };
    case "manualOnly":
      return {
        ...scenarioState("empty"),
        nextEncounter: nextEncounterResponseFixture(),
        competitions: competitionsMineFixture([
          accessibleCompetitionFixture({ resultSource: "manual" }),
        ]),
      };
    case "urgentWithoutClub":
      return { ...scenarioState("invitedWithoutClub"), pendingMatch: true };
    case "invitedWithoutClub":
      return { ...scenarioState("selectClub"), rosterInvitations: invitationsPendingFixture() };
    case "selectClub":
      return {
        profile: playerHomeProfileFixture({ linked: true, club: false }),
        nextEncounter: nextEncounterResponseFixture(null),
        rosterInvitations: invitationsEmptyFixture(),
        recent: recentMatchesNoneFixture(),
        gameProfile: gameProfileHomeFixture(),
        competitions: competitionsMineFixture([]),
        overlay: null,
      };
    case "loadingWithClub":
      return completeDashboard({ profile: "pending" });
    case "loadingNoClub":
      return {
        ...completeDashboard({ profile: "pending" }),
        externalClubId: undefined,
      };
    case "partialLoading":
      return completeDashboard({ recent: "pending", gameProfile: "pending" });
    case "refreshing":
      return completeDashboard({ overlay: "refreshing" });
    case "errorNoData":
      return completeDashboard({
        profile: "error",
        nextEncounter: "error",
        rosterInvitations: "error",
        recent: "error",
        gameProfile: "error",
        competitions: "error",
      });
    case "errorWithCachedData":
      return completeDashboard({ overlay: "error-cached" });
    case "nextEncounterMissing":
      return completeDashboard({ nextEncounter: nextEncounterResponseFixture(null) });
    case "singleCompetitionNoFixture":
      return completeDashboard({
        competitions: competitionsMineFixture([accessibleCompetitionFixture()]),
        nextEncounter: nextEncounterResponseFixture(null),
      });
    case "matchday":
      return completeDashboard();
    case "missed": {
      const { match, listedExternalClubId } = lastHomeMatchFixture();
      return completeDashboard({
        recent: {
          status: "ready",
          matches: [
            { kind: "not_played", match, listedExternalClubId, listedMvpDisplayName: null },
          ],
        },
      });
    }
    case "unavailableRating": {
      const last = lastHomeMatchFixture();
      if (last.kind !== "played") throw new Error("Expected a played fixture");
      return completeDashboard({
        gameProfile: gameProfileHomePartialFixture(),
        recent: {
          status: "ready",
          matches: [
            {
              ...last,
              listedMvpDisplayName: null,
              match: {
                ...last.match,
                home: { ...last.match.home, imageUrl: null },
                away: { ...last.match.away, imageUrl: null },
              },
              appearance: { ...last.appearance, rating: null, assists: null, isMvp: false },
            },
          ],
        },
      });
    }
    default: {
      const _exhaustive: never = id;
      return _exhaustive;
    }
  }
}

function hydrateHomeQueries(client: QueryClient, state: HomeStoryState): void {
  const recent = state.recentInvitation
    ? personalPendingFixture.filter((entry) => entry.kind === "roster_invitation")
    : [];
  client.setQueryData(
    queryKeys.activities.mine({
      status: "open",
      requiresAction: true,
      limit: PENDING_ACTIVITY_LIMIT,
    }),
    {
      activities: state.pendingMatch
        ? personalPendingFixture.map((entry) => ({ ...entry, expiresAt: null }))
        : recent,
      nextCursor: null,
    },
  );
  client.setQueryData(queryKeys.activities.mine({ limit: RECENT_ACTIVITY_LIMIT }), {
    activities: recent,
    nextCursor: null,
  });
  if (state.profile !== "pending" && state.profile !== "error") {
    client.setQueryData(queryKeys.players.me(), state.profile);
  }
  if (state.nextEncounter !== "pending" && state.nextEncounter !== "error") {
    client.setQueryData(queryKeys.players.meNextEncounter(), state.nextEncounter);
  }
  if (state.rosterInvitations !== "pending" && state.rosterInvitations !== "error") {
    client.setQueryData(queryKeys.players.meRosterInvitations(), state.rosterInvitations);
  }
  const dataScope = playerDataScope(typeof state.profile === "string" ? undefined : state.profile);
  const recentKey = recentMatchesKey(state.externalClubId, dataScope);
  if (state.recent !== "pending" && state.recent !== "error") {
    client.setQueryData(recentKey, state.recent);
  }
  if (state.gameProfile !== "pending" && state.gameProfile !== "error") {
    const gameProfileKey = queryKeys.gameData.meGameProfile(
      state.externalClubId ? { externalClubId: state.externalClubId } : {},
    );
    // Stories run outside the session gate, so the scoped key ends without an actor.
    client.setQueryData(
      dataScope ? [...gameProfileKey, dataScope, null] : gameProfileKey,
      state.gameProfile,
    );
  }
  if (state.competitions !== "pending" && state.competitions !== "error") {
    client.setQueryData(queryKeys.competitions.mine(), state.competitions);
  }

  if (state.overlay === "refreshing") {
    client.getQueryCache().find({ queryKey: recentKey })?.setState({ fetchStatus: "fetching" });
  }
  if (state.overlay === "error-cached") {
    client
      .getQueryCache()
      .find({ queryKey: recentKey })
      ?.setState({
        status: "error",
        error: new Error("unavailable"),
        fetchStatus: "idle",
      });
  }
}

function PlayerHomeStoryShell({
  scenario,
  clubAssociationFailed = false,
  locale = "es",
}: {
  readonly scenario: ScenarioId;
  readonly clubAssociationFailed?: boolean;
  readonly locale?: "en" | "es";
}) {
  const state = useMemo(() => scenarioState(scenario), [scenario]);
  const client = useMemo(() => {
    configurePlayerStory({
      profile: state.profile,
      teams: playerTeamsFixture({ teams: [], activeRosterMembershipId: null }),
      rosterInvitations:
        state.rosterInvitations === "pending" || state.rosterInvitations === "error"
          ? state.rosterInvitations
          : state.rosterInvitations,
      nextEncounter: state.nextEncounter,
      addGameAccount: "success",
      setActiveTeam: "success",
      acceptRosterInvitation: "success",
      respondToRosterInvitation: "success",
    });
    configurePlayerMatchesStory({ recent: state.recent });
    configurePlayerStatisticsStory({ profile: state.gameProfile });
    configureCompetitionsStory({ competitions: state.competitions });
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
        mutations: { retry: false },
      },
    });
    hydrateHomeQueries(queryClient, state);
    return queryClient;
  }, [state]);

  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const playerRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player",
      component: () => (
        <PlayerHomePage
          clock={{
            now: () =>
              new Date(scenario === "matchday" ? "2026-09-08T01:00:00Z" : "2026-09-07T05:00:00Z"),
          }}
          externalClubId={state.externalClubId}
          viewerName="David Vargas"
          verification={
            scenario === "selectClub" ||
            scenario === "invitedWithoutClub" ||
            scenario === "urgentWithoutClub"
              ? {
                  email: "david@example.test",
                  sending: false,
                  feedback: null,
                  resend: async () => undefined,
                }
              : undefined
          }
          onDismissClubFailure={clubAssociationFailed ? () => undefined : undefined}
          profileReady
        />
      ),
    });
    const stub = (path: string) =>
      createRoute({
        getParentRoute: () => rootRoute,
        path,
        component: () => null,
      });
    return createRouter({
      routeTree: rootRoute.addChildren([
        playerRoute,
        stub("/player/matches"),
        stub("/player/matches/$providerKey/$externalMatchId"),
        stub("/player/statistics"),
        stub("/player/activity"),
        stub("/player/competitions"),
        stub("/player/competitions/explore"),
        stub("/player/competitions/$competitionId/matches"),
        stub("/orgs/$orgId/competitions/$competitionId/encounters/$encounterId"),
        stub("/player/game-accounts"),
        stub("/invitations"),
      ]),
      history: createMemoryHistory({ initialEntries: ["/player"] }),
    });
  }, [clubAssociationFailed, state.externalClubId, scenario]);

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
  title: "Product/Player/Home",
  parameters: {
    layout: "fullscreen",
    viewport: {
      options: {
        phone360: { name: "Phone 360", styles: { width: "360px", height: "800px" } },
        desktop1366: { name: "Desktop 1366", styles: { width: "1366px", height: "850px" } },
      },
    },
  },
  args: { scenario: "matrix01" },
  argTypes: {
    scenario: { control: "select", options: [...SCENARIO_IDS] },
  },
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

function story(name: string, scenario: ScenarioId, play?: Story["play"]): Story {
  return {
    name,
    args: { scenario },
    render: (args) => <PlayerHomeStoryShell key={args.scenario} scenario={args.scenario} />,
    play,
  };
}

function desktopHome() {
  return window.matchMedia("(min-width: 64rem)").matches;
}

async function expectText(canvasElement: HTMLElement, text: string | RegExp) {
  const canvas = within(canvasElement);
  const matches = await canvas.findAllByText(text);
  await expect(matches[0]).toBeVisible();
}

export const Playground = story("Playground", "matrix01");

export const DatosCompletos = story("Datos completos", "matrix01", async ({ canvasElement }) => {
  await expectText(canvasElement, "Próximo partido");
  await expectText(canvasElement, /Liga Futrob · Jornada 4/);
  const canvas = within(canvasElement);
  await expect(canvas.getByRole("link", { name: /Confirmar selección/ })).toHaveAttribute(
    "href",
    "/orgs/org-1/competitions/cmp-1/encounters/enc-1?from=player-matches",
  );
  await expect(canvas.getByRole("link", { name: "Ver pendientes" })).toHaveAttribute(
    "href",
    "/player/activity?filter=pending",
  );
  await expect(canvas.getByRole("link", { name: "Ver estadísticas" })).toHaveAttribute(
    "href",
    "/player/statistics",
  );
  await expect(canvas.getByRole("link", { name: "Ver mi partido" })).toHaveAttribute(
    "href",
    "/player/matches/ea-clubs/ea-1",
  );
  const summary = within(canvas.getByRole("region", { name: "Resumen" }));
  for (const text of [
    "Partidos",
    "28",
    "Victorias",
    "16",
    "Rating",
    "7,2",
    "Goles + asistencias",
    "29",
  ]) {
    await expect(summary.getByText(text)).toBeVisible();
  }
  await expectText(canvasElement, "Últimos 5 partidos");
  await expect(canvas.getByRole("link", { name: "Ver todas · Mis competiciones" })).toHaveAttribute(
    "href",
    "/player/competitions",
  );

  await expect(
    canvas.getByRole("link", { name: desktopHome() ? "Ver enfrentamiento" : /vs MADERAS FC/ }),
  ).toHaveAttribute(
    "href",
    "/orgs/org-1/competitions/competition-liga/encounters/encounter-liga-4?from=player-matches",
  );
  await expectText(canvasElement, "1 invitación por responder");
  await expect(canvas.getByRole("heading", { name: "davos282" })).toBeVisible();
  await expect(canvas.getByText("10,0")).toBeVisible();
  await expect(canvas.getByText("Goles")).toBeVisible();
  await expect(canvas.getByText("Asistencias")).toBeVisible();
  await expect(canvas.getByRole("link", { name: /^Calendario/ })).toHaveAttribute(
    "href",
    "/player/competitions/competition-liga/matches",
  );
  await expect(canvas.getByRole("link", { name: "Mis partidos" })).toHaveAttribute(
    "href",
    "/player/matches",
  );
  await expect(canvas.getByRole("link", { name: /EA vinculado/ })).toHaveAttribute(
    "href",
    "/player/game-accounts",
  );
  await expect(canvas.getByRole("link", { name: /Invitaciones/ })).toHaveAttribute(
    "href",
    "/invitations",
  );
  await expectText(canvasElement, "MVP");
});

export const Matchday = story("Antes del inicio", "matchday", async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(await canvas.findByRole("link", { name: "Ver enfrentamiento" })).toHaveAttribute(
    "href",
    "/orgs/org-1/competitions/competition-liga/encounters/encounter-liga-4?from=player-matches",
  );
  await expect(canvas.getByText("21:00")).toBeVisible();
  if (desktopHome()) {
    await expect(canvas.getByRole("heading", { name: "davos282" })).toBeVisible();
    await expect(canvas.getByText("10,0")).toBeVisible();
    await expect(canvas.getByRole("link", { name: /^Calendario/ })).toHaveAttribute(
      "href",
      "/player/competitions/competition-liga/matches",
    );
    await expect(canvas.getByRole("link", { name: "Ver mi partido" })).toHaveAttribute(
      "href",
      "/player/matches/ea-clubs/ea-1",
    );
    return;
  }
  await expect(canvas.getByRole("link", { name: /Rating 10/ })).toHaveAttribute(
    "href",
    "/player/matches/ea-clubs/ea-1",
  );
  await expect(canvas.queryByText("Última actuación · EA")).toBeNull();
});
export const ClubOnly = story("No jugaste", "missed", async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(await canvas.findByRole("link", { name: "Ver enfrentamiento" })).toBeVisible();
  if (desktopHome()) await expect(canvas.getByText("No jugaste")).toBeVisible();
  await expect(
    canvas.getByRole("link", { name: desktopHome() ? "Ver partido" : /No jugaste/ }),
  ).toHaveAttribute("href", "/player/matches/ea-clubs/ea-1");
  // A missed match has no rating of its own. The EA summary still has one.
  const summary = canvas.getByRole("region", { name: "Resumen" });
  await expect(within(summary).getByText("Rating")).toBeVisible();
  await expect(canvas.getAllByText("Rating")).toHaveLength(1);
  await expect(canvas.queryByText("Ver mi partido")).toBeNull();
});
export const HomeEnglish: Story = {
  name: "Player home (EN)",
  render: () => <PlayerHomeStoryShell scenario="matrix01" locale="en" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("link", { name: "View pending" })).toHaveAttribute(
      "href",
      "/player/activity?filter=pending",
    );
    const summary = within(canvas.getByRole("region", { name: "Summary" }));
    await expect(summary.getByText("7.2")).toBeVisible();
    await expect(summary.getByText("Goals + assists")).toBeVisible();
    await expect(canvas.getByText("Last 5 matches")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "View stats" })).toHaveAttribute(
      "href",
      "/player/statistics",
    );
  },
};

export const SinInvitaciones = story("Sin invitaciones", "matrix02", async ({ canvasElement }) => {
  await expectText(canvasElement, "Ver historial");
  await expect(within(canvasElement).queryByText("Ver pendientes")).toBeNull();
});

export const PartidosEInvitaciones = story(
  "Partidos e invitaciones",
  "matrix03",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Da el salto a la competición");
    await expectText(canvasElement, "1 invitación por responder");
  },
);

export const SoloActividad = story(
  "Solo actividad de juego",
  "matrix04",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Da el salto a la competición");
    await expectText(canvasElement, "Mis competiciones");
  },
);

export const CompsInvitacionesSinApariciones = story(
  "Competiciones e invitaciones, sin apariciones",
  "matrix05",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Actualizar partidos");
    await expectText(canvasElement, "Todavía no hay partidos registrados");
  },
);

export const CompsSinApariciones = story(
  "Competiciones, sin apariciones",
  "matrix06",
  async ({ canvasElement }) => {
    await expectText(
      canvasElement,
      "Tus estadísticas aparecerán cuando tengas partidos registrados.",
    );
  },
);

export const VinculadoConInvitaciones = story(
  "Vinculado, con invitaciones",
  "matrix07",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Da el salto a la competición");
    await expectText(canvasElement, "1 invitación por responder");
  },
);

export const VinculadoEsperando = story(
  "Vinculado, esperando actividad",
  "matrix08",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Ver historial");
    await expectText(canvasElement, "Mis competiciones");
    await expectText(canvasElement, /Tu rendimiento en /);
    await expectText(canvasElement, "Actualizar partidos");
    await expect(within(canvasElement).queryByRole("region", { name: "Resumen" })).toBeNull();
  },
);

export const ActividadPendiente = story(
  "Actividad de Futrob, pendiente de vinculación",
  "matrix09",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Registrar identificador");
    await expectText(canvasElement, "Sin identificador de juego");
    await expectText(canvasElement, "Mis competiciones");
  },
);

export const CompsPendiente = story(
  "Competiciones, pendiente de vinculación",
  "matrix10",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Registrar identificador");
  },
);

export const InvitacionesParaEmpezar = story(
  "Invitaciones para empezar",
  "matrix11",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Da el salto a la competición");
    await expectText(canvasElement, "1 invitación por responder");
  },
);

export const VacioInicial = story("Vacío inicial", "matrix12", async ({ canvasElement }) => {
  await expectText(canvasElement, "Da el salto a la competición");
  await expectText(canvasElement, "Ver historial");
  await expectText(canvasElement, "Registrar identificador");
});

export const Empty = story("Empty", "empty", async ({ canvasElement }) => {
  await expectText(canvasElement, "Empieza con tus datos de juego");
  await expectText(canvasElement, "Registrar identificador");
});

export const ManualOnly = story(
  "Solo competiciones manuales",
  "manualOnly",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Liga Futrob");
    await expect(within(canvasElement).queryByText("Registrar identificador")).toBeNull();
  },
);

export const SelectClub = story("Select club", "selectClub", async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expectText(canvasElement, "Hola, David");
  await expectText(canvasElement, "¿En qué club juegas?");
  await expect(canvas.getByRole("button", { name: "Buscar mi club" })).toBeVisible();
  await expect(canvas.getByRole("link", { name: /Explorar competiciones/ })).toHaveAttribute(
    "href",
    "/player/competitions/explore",
  );
  await expect(canvas.getByRole("link", { name: /Invitaciones/ })).toHaveAttribute(
    "href",
    "/invitations",
  );
  await expect(canvas.queryByText("Actividad reciente")).toBeNull();
  await expect(canvas.queryByText("Tu club quedó sin asociar")).toBeNull();
});

export const InvitacionSinClub = story(
  "Sin club · correo e invitación",
  "invitedWithoutClub",
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expectText(canvasElement, "Invitación de Sirius FC");
    await expect(canvas.getByRole("button", { name: "Reenviar enlace" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Ver invitación" })).toHaveAttribute(
      "href",
      "/invitations",
    );
    await expect(canvas.getByRole("link", { name: /Datos de juego/ })).toHaveAttribute(
      "href",
      "/player/game-accounts",
    );
  },
);

export const PendienteSinClub = story(
  "Sin club · confirmación pendiente",
  "urgentWithoutClub",
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expectText(canvasElement, "Ver pendientes");
    await expectText(canvasElement, "Confirma tu correo");
    await expect(canvas.queryByText("Invitación de Sirius FC")).toBeNull();
    await expect(canvas.getByRole("link", { name: /1 invitación por responder/ })).toHaveAttribute(
      "href",
      "/invitations",
    );
  },
);

export const LoadingWithClub = story("Loading with club", "loadingWithClub");

export const LoadingNoClub = story("Loading without club", "loadingNoClub");

export const PartialLoading = story(
  "Partial loading",
  "partialLoading",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Próximo partido");
  },
);

export const Refreshing = story("Refreshing", "refreshing", async ({ canvasElement }) => {
  await expectText(canvasElement, /Actualizado/);
});

export const ErrorNoData = story("Error without data", "errorNoData", async ({ canvasElement }) => {
  await expectText(canvasElement, "No se pudo cargar");
});

export const ErrorWithCachedData = story(
  "Error with cached data",
  "errorWithCachedData",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "MVP");
    await expectText(canvasElement, /Actualizado/);
  },
);

export const NextEncounterMissing = story(
  "Next encounter missing",
  "nextEncounterMissing",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Sin enfrentamientos programados");
    await expectText(canvasElement, "Ver mis competiciones");
  },
);

export const SingleCompetitionNoFixture = story(
  "Una competición sin enfrentamiento programado",
  "singleCompetitionNoFixture",
  async ({ canvasElement }) => {
    await expectText(canvasElement, "Sin enfrentamientos programados");
    await expect(
      within(canvasElement).getByRole("link", { name: "Ver partidos de la competición" }),
    ).toHaveAttribute("href", "/player/competitions/competition-liga/matches");
  },
);

export const UnavailableRating = story(
  "Rating sin datos",
  "unavailableRating",
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const emptyRating = await canvas.findByText("Rating no disponible");
    await expect(emptyRating).toBeVisible();
    const summary = within(canvas.getByRole("region", { name: "Resumen" }));
    await expect(summary.getByText("Sin datos")).toBeVisible();
    await expect(canvas.getByText("0", { selector: "b" })).toBeVisible();
    await expect(canvas.queryByText(/^asistencias$/i)).toBeNull();
  },
);

export const DesktopActivity: Story = {
  ...story("Actividad con teclado", "recentInvitation", async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const stats = await canvas.findByRole("link", { name: "Ver estadísticas" });
    const activity = await canvas.findByRole("link", { name: "Ver toda la actividad" });
    const invitation = canvas.getByRole("link", { name: /Responder invitación/ });
    const matches = canvas.getByRole("link", { name: "Mis partidos" });
    await expect(desktopHome()).toBe(true);
    matches.focus();
    await userEvent.tab();
    await expect(stats).toHaveFocus();
    await userEvent.tab();
    await expect(activity).toHaveFocus();
    await userEvent.tab();
    await expect(invitation).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole("link", { name: /Mis competiciones/ })).toHaveFocus();
  }),
  globals: { viewport: { value: "desktop1366", isRotated: false } },
};

export const Mobile: Story = {
  ...story("Mobile", "matrix01", async (context) => {
    await expect(window.innerWidth).toBe(360);
    await DatosCompletos.play?.(context);
    const summary = within(context.canvasElement).getByRole("region", { name: "Resumen" });
    const tiles = Array.from(summary.querySelectorAll('[data-slot="stat"]'));
    await expect(tiles).toHaveLength(4);
    const rects = tiles.map((tile) => tile.getBoundingClientRect());
    await expect(new Set(rects.map((rect) => Math.round(rect.left))).size).toBe(2);
    await expect(new Set(rects.map((rect) => Math.round(rect.top))).size).toBe(2);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  }),
  globals: { viewport: { value: "phone360", isRotated: false } },
};

/** Onboarding finished but EA did not answer when saving the club (`?clubAssociation=failed`). */
export const ClubSinAsociar: Story = {
  name: "Club sin asociar",
  args: { scenario: "selectClub" },
  render: (args) => (
    <PlayerHomeStoryShell clubAssociationFailed key={args.scenario} scenario={args.scenario} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Tu club quedó sin asociar")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Buscar de nuevo" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Ir a Datos de juego" })).toHaveAttribute(
      "href",
      "/player/game-accounts",
    );
    await expect(canvas.getByRole("button", { name: "Cerrar aviso" })).toBeVisible();
  },
};
