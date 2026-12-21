import { useMemo, type ReactNode } from "react";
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
import "@/styles.css";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  portalRefFixture,
  publicBracketFixture,
  publicCalendarFixture,
  publicCompetitionFixture,
  publicCoverStandingsFixture,
  publicRankingFixture,
  publicRulesFixture,
  publicGroupStandingsFixture,
  publicStandingsFixture,
  publicTeamFixture,
} from "./public-portal.fixtures.ts";
import { PortalCalendarView } from "./public-portal-calendar.tsx";
import { coverLeadersFromRankings, PortalCoverView } from "./public-portal-cover.tsx";
import { PublicPortalLayout } from "./public-portal-layout.tsx";
import { portalCalendarProgress, portalPath, type PortalSection } from "./public-portal-model.ts";
import { PortalFrameLoading, PortalSectionLoading } from "./public-portal-skeleton.tsx";
import { PortalError, PortalNotFound } from "./public-portal-states.tsx";
import { PortalBracketView, PortalRulesView, PortalTeamsView } from "./public-portal-structure.tsx";
import { PortalRankingView, PortalStandingsView } from "./public-portal-tables.tsx";

type Scenario =
  | "cover"
  | "singleMatch"
  | "beforeKickoff"
  | "finished"
  | "finishedEmpty"
  | "finishedNoTeams"
  | "coverEmpty"
  | "knockout"
  | "paused"
  | "sixRounds"
  | "teamCalendar"
  | "calendar"
  | "noFixture"
  | "noFixtureOrTeams"
  | "standings"
  | "standingsGroups"
  | "standingsEmpty"
  | "bracket"
  | "bracketEmpty"
  | "teams"
  | "teamsEmpty"
  | "rankings"
  | "rankingsEmpty"
  | "rules"
  | "rulesEmpty"
  | "rulesSwiss"
  | "loadingCover"
  | "loadingCalendar"
  | "loadingStandings"
  | "loadingBracket"
  | "loadingTeams"
  | "loadingRankings"
  | "loadingRules"
  | "loadingFrame"
  | "error"
  | "notFound";

const CALENDAR = { timeZone: "America/Lima", entries: publicCalendarFixture };
const NO_CALENDAR = { timeZone: "America/Lima", entries: [] };
const FINISHED_STANDINGS = {
  ...publicStandingsFixture,
  rows: [
    ...publicStandingsFixture.rows.map((row) =>
      row.position === 1
        ? { ...row, played: 2, wins: 2, goalsFor: 3, points: 6, goalDifference: 2 }
        : {
            ...row,
            played: 2,
            wins: 1,
            goalsFor: 2,
            points: 2,
            goalDifference: 0,
            pointsDeducted: 1,
            teamRef: publicTeamFixture.ref,
          },
    ),
    {
      teamName: "Unión Oeste",
      position: 3,
      played: 2,
      wins: 0,
      draws: 0,
      losses: 2,
      goalsFor: 0,
      goalsAgainst: 2,
      goalDifference: -2,
      points: 0,
      form: [],
    },
  ],
};
const COVER_LEADERS = coverLeadersFromRankings([
  publicRankingFixture,
  {
    ...publicRankingFixture,
    kind: "assister",
    rows: publicRankingFixture.rows.map((row) => ({ ...row, value: 3 })),
  },
  {
    ...publicRankingFixture,
    kind: "rating",
    rows: publicRankingFixture.rows.slice(0, 1).map((row) => ({ ...row, value: 8.75 })),
  },
]);
function competitionFor(scenario: Scenario) {
  if (scenario === "finishedEmpty" || scenario === "finishedNoTeams")
    return {
      ...publicCompetitionFixture,
      status: "finished" as const,
      approvedTeamCount:
        scenario === "finishedNoTeams" ? 0 : publicCompetitionFixture.approvedTeamCount,
    };
  if (scenario === "noFixtureOrTeams" || scenario === "teamsEmpty") {
    return { ...publicCompetitionFixture, approvedTeamCount: 0 };
  }
  if (scenario === "cover")
    return {
      ...publicCompetitionFixture,
      approvedTeamCount: publicCoverStandingsFixture.rows.length,
    };
  if (scenario === "rulesSwiss") return { ...publicCompetitionFixture, format: "swiss" as const };
  if (scenario === "finished")
    return {
      ...publicCompetitionFixture,
      status: "finished" as const,
      format: "league" as const,
      championName: "Atlético Norte",
    };
  if (scenario === "paused") return { ...publicCompetitionFixture, status: "paused" as const };
  if (scenario === "knockout") return { ...publicCompetitionFixture, format: "knockout" as const };
  return publicCompetitionFixture;
}

function calendarFor(scenario: Scenario) {
  if (scenario === "singleMatch")
    return { ...CALENDAR, entries: publicCalendarFixture.slice(0, 1) };
  if (scenario === "sixRounds") {
    return {
      ...CALENDAR,
      entries: Array.from({ length: 6 }, (_, index) => ({
        ...publicCalendarFixture[0]!,
        roundNumber: index + 1,
      })),
    };
  }
  if (
    scenario === "finishedEmpty" ||
    scenario === "finishedNoTeams" ||
    scenario === "coverEmpty" ||
    scenario === "noFixture" ||
    scenario === "noFixtureOrTeams" ||
    scenario === "teamsEmpty"
  ) {
    return NO_CALENDAR;
  }
  if (scenario === "beforeKickoff")
    return {
      ...CALENDAR,
      entries: publicCalendarFixture.map((entry) => ({
        ...entry,
        status: "scheduled" as const,
        score: null,
      })),
    };
  if (scenario === "finished")
    return {
      ...CALENDAR,
      entries: publicCalendarFixture.filter((entry) => entry.status === "official"),
    };
  return CALENDAR;
}

const SECTION_OF: Record<Exclude<Scenario, "notFound">, PortalSection> = {
  cover: "cover",
  singleMatch: "cover",
  beforeKickoff: "cover",
  finished: "cover",
  finishedEmpty: "cover",
  finishedNoTeams: "cover",
  coverEmpty: "cover",
  knockout: "cover",
  paused: "cover",
  calendar: "calendar",
  teamCalendar: "calendar",
  sixRounds: "calendar",
  noFixture: "calendar",
  noFixtureOrTeams: "calendar",
  standings: "standings",
  standingsGroups: "standings",
  standingsEmpty: "standings",
  bracket: "bracket",
  bracketEmpty: "bracket",
  teams: "teams",
  teamsEmpty: "teams",
  rankings: "rankings",
  rankingsEmpty: "rankings",
  rules: "rules",
  rulesSwiss: "rules",
  rulesEmpty: "rules",
  loadingCover: "cover",
  loadingCalendar: "calendar",
  loadingStandings: "standings",
  loadingBracket: "bracket",
  loadingTeams: "teams",
  loadingRankings: "rankings",
  loadingRules: "rules",
  loadingFrame: "standings",
  error: "standings",
};

function body(scenario: Exclude<Scenario, "notFound">): ReactNode {
  switch (scenario) {
    case "singleMatch":
    case "beforeKickoff":
    case "finishedEmpty":
    case "finishedNoTeams":
    case "coverEmpty":
    case "knockout":
    case "paused":
    case "finished":
    case "cover": {
      const calendar = calendarFor(scenario);
      const official = calendar.entries.some((entry) => entry.status === "official");
      return (
        <PortalCoverView
          calendar={calendar}
          competition={competitionFor(scenario)}
          leaders={official ? COVER_LEADERS : []}
          portalRef={portalRefFixture}
          standings={
            scenario === "cover"
              ? publicCoverStandingsFixture
              : scenario === "finished"
                ? FINISHED_STANDINGS
                : official && scenario !== "knockout"
                  ? {
                      ...publicStandingsFixture,
                      rows: publicStandingsFixture.rows.map((row) =>
                        row.teamName === publicTeamFixture.name
                          ? { ...row, teamRef: publicTeamFixture.ref }
                          : row,
                      ),
                    }
                  : null
          }
        />
      );
    }
    case "teamCalendar":
      return (
        <PortalCalendarView
          portalRef={portalRefFixture}
          calendar={CALENDAR}
          team={publicTeamFixture.name}
        />
      );
    case "sixRounds":
    case "calendar":
      return <PortalCalendarView portalRef={portalRefFixture} calendar={calendarFor(scenario)} />;
    case "noFixture":
    case "noFixtureOrTeams":
      return (
        <PortalCalendarView
          approvedTeamCount={competitionFor(scenario).approvedTeamCount}
          calendar={NO_CALENDAR}
          portalRef={portalRefFixture}
        />
      );
    case "standings":
      return <PortalStandingsView standings={publicStandingsFixture} />;
    case "standingsGroups":
      return <PortalStandingsView standings={publicGroupStandingsFixture} />;
    case "standingsEmpty":
      return (
        <PortalStandingsView
          portalRef={portalRefFixture}
          standings={{ tables: [], rows: [], swiss: null, qualifyingSpots: null, updatedAt: null }}
        />
      );
    case "bracket":
      return <PortalBracketView bracket={publicBracketFixture} format="league-playoffs" />;
    case "bracketEmpty":
      return (
        <PortalBracketView bracket={null} format="league-playoffs" portalRef={portalRefFixture} />
      );
    case "teams":
      return (
        <PortalTeamsView
          portalRef={portalRefFixture}
          standings={publicGroupStandingsFixture}
          teams={publicGroupStandingsFixture.tables.flatMap(({ rows }) =>
            rows.map(({ teamName: name }) =>
              name === publicTeamFixture.name ? { name, ref: publicTeamFixture.ref } : { name },
            ),
          )}
        />
      );
    case "teamsEmpty":
      return (
        <PortalTeamsView
          competition={competitionFor(scenario)}
          portalRef={portalRefFixture}
          teams={[]}
        />
      );
    case "rankings":
      return <PortalRankingView portalRef={portalRefFixture} ranking={publicRankingFixture} />;
    case "rankingsEmpty":
      return (
        <PortalRankingView
          portalRef={portalRefFixture}
          progress={portalCalendarProgress(
            calendarFor(scenario).entries,
            competitionFor(scenario).status,
          )}
          ranking={{ kind: "assister", rows: [], updatedAt: null }}
        />
      );
    case "rules":
      return <PortalRulesView portalRef={portalRefFixture} rules={publicRulesFixture} />;
    case "rulesEmpty":
      return (
        <PortalRulesView
          portalRef={portalRefFixture}
          approvedTeamCount={competitionFor(scenario).approvedTeamCount}
          progress={portalCalendarProgress(
            calendarFor(scenario).entries,
            competitionFor(scenario).status,
          )}
          rules={{ ...publicRulesFixture, teams: null, stages: [], maxRosterSize: null }}
        />
      );
    case "rulesSwiss":
      return (
        <PortalRulesView
          portalRef={portalRefFixture}
          rules={{
            ...publicRulesFixture,
            format: "swiss",
            stages: publicRulesFixture.stages.filter(({ stage }) => stage === "regular"),
          }}
        />
      );
    case "loadingCover":
      return <PortalSectionLoading portalRef={portalRefFixture} section="cover" />;
    case "loadingCalendar":
      return <PortalSectionLoading section="calendar" />;
    case "loadingStandings":
      return <PortalSectionLoading section="standings" />;
    case "loadingBracket":
      return <PortalSectionLoading section="bracket" />;
    case "loadingTeams":
      return <PortalSectionLoading section="teams" />;
    case "loadingRankings":
      return <PortalSectionLoading section="rankings" />;
    case "loadingRules":
      return <PortalSectionLoading section="rules" />;
    case "loadingFrame":
      return <PortalFrameLoading />;
    case "error":
      return <PortalError onRetry={() => undefined} />;
    default: {
      const exhaustive: never = scenario;
      return exhaustive;
    }
  }
}

function PortalStory({
  locale,
  scenario,
}: {
  readonly locale: Locale;
  readonly scenario: Scenario;
}) {
  const router = useMemo(() => {
    const competition = competitionFor(scenario);
    const rootRoute = createRootRoute({ component: Outlet });
    const home = createRoute({
      getParentRoute: () => rootRoute,
      path: "/",
      component: () => <p>Futrob</p>,
    });
    const portal = createRoute({
      getParentRoute: () => rootRoute,
      path: "/$organizationSlug/$competitionKey/$",
      component: () =>
        scenario === "notFound" ? (
          <PortalNotFound />
        ) : scenario === "loadingFrame" ? (
          body(scenario)
        ) : (
          <PublicPortalLayout
            competition={competition}
            championName={competition.championName ?? null}
            coverWithoutFixtures={scenario === "coverEmpty"}
            portalRef={portalRefFixture}
            progress={portalCalendarProgress(calendarFor(scenario).entries, competition.status)}
            section={SECTION_OF[scenario]}
          >
            {body(scenario)}
          </PublicPortalLayout>
        ),
    });
    const section = scenario === "notFound" ? "cover" : SECTION_OF[scenario];
    return createRouter({
      routeTree: rootRoute.addChildren([home, portal]),
      history: createMemoryHistory({
        initialEntries: [`${portalPath(portalRefFixture, section)}/`],
      }),
    });
  }, [scenario]);
  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <RouterProvider router={router} />
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Public portal/Competition",
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  args: { scenario: "cover", locale: "es" },
  argTypes: {
    scenario: {
      control: "select",
      options: [
        "cover",
        "singleMatch",
        "beforeKickoff",
        "finished",
        "finishedEmpty",
        "finishedNoTeams",
        "coverEmpty",
        "paused",
        "knockout",
        "calendar",
        "teamCalendar",
        "sixRounds",
        "noFixture",
        "noFixtureOrTeams",
        "standings",
        "standingsGroups",
        "standingsEmpty",
        "bracket",
        "bracketEmpty",
        "teams",
        "teamsEmpty",
        "rankings",
        "rankingsEmpty",
        "rules",
        "rulesSwiss",
        "rulesEmpty",
        "loadingCover",
        "loadingCalendar",
        "loadingStandings",
        "loadingBracket",
        "loadingTeams",
        "loadingRankings",
        "loadingRules",
        "loadingFrame",
        "error",
        "notFound",
      ] satisfies Scenario[],
    },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  render: (args) => <PortalStory key={`${args.scenario}-${args.locale}`} {...args} />,
} satisfies Meta<{ readonly scenario: Scenario; readonly locale: Locale }>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Cover: Story = {
  name: "Portada",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.findByRole("heading", { level: 1, name: "Liga Norte Apertura" }),
    ).resolves.toBeVisible();
    await expect(
      canvas.findByRole("article", { name: "Próximo enfrentamiento" }),
    ).resolves.toBeVisible();
    const scores = await canvas.findAllByLabelText("Resultado oficial 2–1");
    await expect(scores).toHaveLength(1);
    const featured = within(canvas.getByRole("article", { name: "Partido destacado" }));
    const next = within(canvas.getByRole("article", { name: "Próximo enfrentamiento" }));
    await expect(next.getByText("Torneo · Lima")).toBeVisible();
    await expect(next.getByText("20:00")).toBeVisible();
    await expect(next.getByText(/9 nov/)).toBeVisible();
    await expect(
      next.getByRole("link", { name: "Ver partidos de Deportivo Este" }),
    ).toHaveAttribute("href", "/liga-norte/cmp_apertura/calendar?team=Deportivo+Este");
    await expect(featured.getByRole("link", { name: "Ver partidos de Real Sur" })).toHaveAttribute(
      "href",
      "/liga-norte/cmp_apertura/calendar?team=Real+Sur",
    );
    await expect(canvas.getByRole("link", { name: "Real Sur" })).toHaveAttribute(
      "href",
      "/liga-norte/cmp_apertura/teams/Zk3pQ9wX1aB2",
    );
    const standings = within(canvas.getByRole("table"));
    await expect(standings.getByText("1 equipo intermedio")).toBeVisible();
    await expect(standings.getByText("2 equipos intermedios")).toBeVisible();
    // Only the spectator share action and, when links overflow, the section picker (UX-PUB-001).
    await expect(canvas.getByRole("button", { name: "Compartir" })).toBeVisible();
    for (const button of canvas.getAllByRole("button")) {
      await expect(button).toHaveAccessibleName(/^(Compartir|Más secciones)$/);
    }
  },
};
export const SingleMatch: Story = {
  name: "Portada con un partido",
  args: { scenario: "singleMatch" },
};
export const BeforeKickoff: Story = { name: "Antes de jugar", args: { scenario: "beforeKickoff" } };
export const Finished: Story = { name: "Finalizada", args: { scenario: "finished" } };
export const FinishedEmpty: Story = {
  name: "Finalizada sin resultados",
  args: { scenario: "finishedEmpty" },
};
export const FinishedNoTeams: Story = {
  name: "Finalizada sin resultados ni equipos",
  args: { scenario: "finishedNoTeams" },
};
export const CoverEmpty: Story = {
  name: "Portada sin calendario",
  args: { scenario: "coverEmpty" },
};
export const Knockout: Story = { name: "Eliminatoria", args: { scenario: "knockout" } };
export const Paused: Story = { name: "En pausa", args: { scenario: "paused" } };
export const TeamCalendar: Story = {
  name: "Calendario de un equipo",
  args: { scenario: "teamCalendar" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const summary = within(await canvas.findByRole("region", { name: "Ver partidos de Real Sur" }));
    const next = within(summary.getByRole("article", { name: "Próximo enfrentamiento" }));
    await expect(next.getByText("Torneo · Lima")).toBeVisible();
    await expect(next.getByText("20:00")).toBeVisible();
    await expect(next.getByRole("link", { name: "Ver partidos de Deportivo Este" })).toBeVisible();
  },
};
export const TeamCalendarRecovery: Story = {
  name: "Recuperar el calendario del equipo",
  args: { scenario: "teamCalendar" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("tab", { name: "Agenda" }));
    const toggle = canvas.queryByRole("button", { name: "Jornada y estado" });
    if (toggle) await userEvent.click(toggle);
    await userEvent.click(canvas.getByRole("combobox", { name: "Filtrar por estado" }));
    await userEvent.click(await page.findByRole("option", { name: "Pendiente de resultado" }));
    await userEvent.click(
      await canvas.findByRole("button", { name: "Ver los 2 partidos de Real Sur" }),
    );
    await expect(
      await canvas.findByRole("region", { name: "Ver partidos de Real Sur" }),
    ).toHaveFocus();
    await expect(canvas.getByRole("tab", { name: "Agenda" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
};
export const Calendar: Story = { name: "Calendario y resultados", args: { scenario: "calendar" } };
export const LargeTextRoundPicker: Story = {
  name: "Seis jornadas · texto al 200 %",
  args: { scenario: "sixRounds" },
  globals: { viewport: { value: "phone360" } },
  parameters: {
    viewport: {
      options: { phone360: { name: "Phone 360", styles: { width: "360px", height: "800px" } } },
    },
  },
  beforeEach: () => {
    const root = document.documentElement;
    const previous = root.style.fontSize;
    root.style.fontSize = "200%";
    return () => {
      root.style.fontSize = previous;
    };
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const canvas = within(canvasElement);
    const trigger = await canvas.findByRole("button", { name: "Jornada 1" });
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const filters = canvas.getByRole("button", { name: "Jornada y estado" });
    await expect(filters).toBeVisible();
    await expect(filters.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    await userEvent.click(trigger);
    const popup = await page.findByRole("dialog", { name: "Ir a otra jornada" });
    const rounds = within(popup).getAllByRole("link");
    await expect(rounds).toHaveLength(6);
    await expect(popup.scrollWidth).toBeLessThanOrEqual(popup.clientWidth);
    const bounds = popup.getBoundingClientRect();
    for (const round of rounds) {
      const box = round.getBoundingClientRect();
      await expect(box.left).toBeGreaterThanOrEqual(bounds.left);
      await expect(box.right).toBeLessThanOrEqual(bounds.right);
      await expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    const first = rounds[0]!;
    const below = rounds.find((round) => round.offsetTop > first.offsetTop);
    await expect(below).toBeDefined();
    await waitFor(() => expect(first).toHaveFocus());
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => expect(below).toHaveFocus());
    await userEvent.keyboard("{ArrowUp}");
    await waitFor(() => expect(first).toHaveFocus());
    await userEvent.keyboard("{End}");
    await waitFor(() => expect(rounds.at(-1)).toHaveFocus());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};
export const NoFixture: Story = { name: "Sin fixture", args: { scenario: "noFixture" } };
export const NoFixtureOrTeams: Story = {
  name: "Sin partidos ni equipos",
  args: { scenario: "noFixtureOrTeams" },
};
export const Standings: Story = { name: "Tabla", args: { scenario: "standings" } };
export const StandingsGroups: Story = {
  name: "Tabla por grupos",
  args: { scenario: "standingsGroups" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Grupo A" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Grupo B" })).toBeVisible();
    await expect(canvas.getAllByText("El primero clasifica a la siguiente fase")).toHaveLength(2);
  },
};
export const StandingsEmpty: Story = { name: "Tabla vacía", args: { scenario: "standingsEmpty" } };
export const Bracket: Story = { name: "Bracket", args: { scenario: "bracket" } };
export const BracketTeam: Story = {
  name: "Eliminatorias por equipo",
  args: { scenario: "bracket" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("combobox", { name: "Seguir a un equipo" }));
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole("option", { name: "Real Sur" }));
    await userEvent.click(canvas.getByRole("tab", { name: "Lista" }));
    const match = within(await canvas.findByRole("region", { name: "Ronda 2 · Cruce 1" }));
    await expect(match.getByText("Ganador del cruce 1 (ronda 1)")).toBeVisible();
    await expect(match.getByText("Torneo · Lima")).toBeVisible();
    await expect(match.getByText("20:00")).toBeVisible();
    await expect(canvas.getByText("Descanso")).toBeVisible();
    await expect(canvas.queryByText("1.º de la fase anterior")).toBeNull();
  },
};
export const BracketEmpty: Story = {
  name: "Bracket sin cuadro",
  args: { scenario: "bracketEmpty" },
};
export const Teams: Story = { name: "Equipos", args: { scenario: "teams" } };
export const TeamsEmpty: Story = { name: "Equipos vacío", args: { scenario: "teamsEmpty" } };
export const Rankings: Story = { name: "Rankings", args: { scenario: "rankings" } };
export const RankingsEmpty: Story = { name: "Ranking vacío", args: { scenario: "rankingsEmpty" } };
export const RulesSwiss: Story = { name: "Reglamento suizo", args: { scenario: "rulesSwiss" } };
export const RulesEmpty: Story = {
  name: "Reglamento sin publicar",
  args: { scenario: "rulesEmpty" },
};
export const Rules: Story = { name: "Reglamento", args: { scenario: "rules" } };
export const LoadingCover: Story = { name: "Cargando portada", args: { scenario: "loadingCover" } };
export const LoadingCalendar: Story = {
  name: "Cargando calendario",
  args: { scenario: "loadingCalendar" },
};
export const LoadingStandings: Story = {
  name: "Cargando tabla",
  args: { scenario: "loadingStandings" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const busy = canvasElement.querySelector("[aria-busy='true']");
    const status = canvas.getByRole("status", { name: "Cargando la sección" });
    await expect(busy).toHaveAttribute("aria-label", "Cargando la sección");
    await expect(busy?.contains(status)).toBe(false);
    await expect(
      canvas.findByText("Tabla oficial, calculada solo con resultados oficializados."),
    ).resolves.toBeVisible();
    const tables = canvasElement.querySelectorAll("[data-slot='table-container']");
    await expect(tables).toHaveLength(1);
    await expect(tables[0]).toHaveAttribute("tabindex", "-1");
    canvas.getByRole("link", { name: "Reglamento" }).focus();
    await userEvent.tab();
    await expect(tables[0]).not.toHaveFocus();
    await expect(canvas.queryByText("Atlético Norte")).toBeNull();
  },
};
export const LoadingBracket: Story = {
  name: "Cargando bracket",
  args: { scenario: "loadingBracket" },
};
export const LoadingTeams: Story = { name: "Cargando equipos", args: { scenario: "loadingTeams" } };
export const LoadingRankings: Story = {
  name: "Cargando rankings",
  args: { scenario: "loadingRankings" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const kinds = await canvas.findByRole("navigation", { name: "Tipo de ranking" });
    await expect(kinds).toBeVisible();
    await expect(within(kinds).getByText("Goleadores")).toBeVisible();
    await expect(within(kinds).queryByRole("link")).toBeNull();
    const table = canvasElement.querySelector("[data-slot='table-container']");
    await expect(table).toHaveAttribute("tabindex", "-1");
  },
};
export const LoadingRules: Story = {
  name: "Cargando reglamento",
  args: { scenario: "loadingRules" },
};
export const LoadingFrame: Story = {
  name: "Cargando competición",
  args: { scenario: "loadingFrame" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const busy = canvasElement.querySelector("[aria-busy='true']");
    const status = canvas.getByRole("status", { name: "Cargando la competición" });
    await expect(busy).toHaveAttribute("aria-label", "Cargando la competición");
    await expect(busy?.contains(status)).toBe(false);
    await expect(canvas.queryByRole("heading", { name: "Liga Norte Apertura" })).toBeNull();
    await expect(canvas.findByRole("link", { name: "Futrob" })).resolves.toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Tabla" })).toBeNull();
    await expect(canvas.findByText("Tabla")).resolves.toBeVisible();
    const table = canvasElement.querySelector("[data-slot='table-container']");
    await expect(table).toHaveAttribute("tabindex", "-1");
  },
};
export const LoadingFrameNarrow: Story = {
  name: "Cargando competición · 390",
  args: { scenario: "loadingFrame" },
  globals: { viewport: { value: "phone390" } },
  parameters: {
    viewport: {
      options: { phone390: { name: "Phone 390", styles: { width: "390px", height: "844px" } } },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const busy = canvasElement.querySelector("[aria-busy='true']");
    const status = canvas.getByRole("status", { name: "Cargando la competición" });
    await expect(busy).toHaveAttribute("aria-label", "Cargando la competición");
    await expect(busy?.contains(status)).toBe(false);

    const nav = await canvas.findByRole("navigation", { name: "Secciones de la competición" });
    await expect(nav.querySelector("a")).toBeNull();

    const tabs = within(nav).getByRole("list", { name: "Secciones de la competición" });
    await expect(tabs).toHaveAttribute("tabindex", "0");
    await expect(tabs.scrollWidth).toBeGreaterThan(tabs.clientWidth);

    const brand = canvas.getByRole("link", { name: "Futrob" });
    brand.focus();
    await userEvent.tab();
    await expect(tabs).toHaveFocus();

    const lastLabel = within(tabs).getByText("Reglamento");
    await expect(lastLabel.getBoundingClientRect().right).toBeGreaterThan(
      tabs.getBoundingClientRect().right,
    );
    lastLabel.scrollIntoView({ inline: "end", block: "nearest" });
    await expect(tabs.scrollLeft).toBeGreaterThan(0);
    await expect(lastLabel.getBoundingClientRect().right).toBeLessThanOrEqual(
      tabs.getBoundingClientRect().right + 1,
    );
    await expect(lastLabel).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
export const LoadingStandingsNarrow: Story = {
  name: "Cargando tabla · 390",
  args: { scenario: "loadingStandings" },
  globals: { viewport: { value: "mobile1" } },
};
export const ReadError: Story = { name: "Error de lectura", args: { scenario: "error" } };
export const NotFound: Story = { name: "No disponible", args: { scenario: "notFound" } };
export const CoverEnglishNarrow: Story = {
  name: "Portada (EN, estrecho)",
  args: { scenario: "cover", locale: "en" },
  globals: { viewport: { value: "mobile1" } },
};
