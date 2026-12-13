import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CompetitionFormatDto } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { groupsKnockoutFixture, noFixture, swissFixture } from "./competition-fixture.fixtures.ts";
import { CompetitionFixturePageView } from "./competition-fixture-page.tsx";
import {
  competitionFixturePageState,
  type CompetitionFixturePageState,
  type FixtureGenerateSource,
} from "./competition-fixture-state.ts";
import {
  FIXTURE_CALENDAR_NOW,
  LEAGUE_PLAYOFFS_NOW,
  LONG_LEAGUE_NOW,
  leagueFixture,
  leaguePlayoffsFixture,
  longLeagueFixture,
} from "./fixture-calendar.fixtures.ts";
import type { FixtureCalendarViewKind } from "./fixture-calendar.tsx";
import type { FixtureCommands } from "./swiss-fixture-commands.ts";
import { fixtureCalendarSearchSchema } from "./fixture-calendar-search.ts";

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: { default: "1rem", [media.lg]: "2.5rem" },
    paddingBlock: "1.5rem",
  },
  // Mirrors the authenticated shell: a fixed-height frame whose #app-main scrolls below a
  // 3.5rem command bar and is a size container (see authenticated-shell.tsx).
  shell: {
    display: "flex",
    flexDirection: "column",
    height: "100svh",
    overflow: "hidden",
    backgroundColor: colors.background,
  },
  shellBar: {
    height: "3.5rem",
    flexShrink: 0,
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: colors.border,
  },
  shellMain: {
    minHeight: 0,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "0%",
    overflowY: "auto",
    containerType: "size",
    padding: "1.5rem",
  },
});

const retry = () => undefined;

type Scenario =
  | "league"
  | "leaguePlayoffs"
  | "longLeague"
  | "knockout"
  | "stale"
  | "empty"
  | "loading"
  | "notFound"
  | "error"
  | "swiss"
  | "swissManage"
  | "manage"
  | "manageLocked"
  | "generateLeague"
  | "generateKnockout"
  | "generateGroups"
  | "generateLeaguePlayoffs"
  | "generateSwiss"
  | "unpublished"
  | "needsTeams";

const source = (
  format: CompetitionFormatDto,
  overrides: Partial<FixtureGenerateSource> = {},
): FixtureGenerateSource => ({
  status: "published",
  format,
  timeZone: "America/Lima",
  teamCount: 8,
  ...overrides,
});

const generateState = (generate: FixtureGenerateSource) =>
  competitionFixturePageState({
    data: noFixture,
    failed: false,
    refused: false,
    retry,
    generate,
  });

/** An organizer on a generated league: «Regenerar calendario» and «Editar» on every row. */
const manageState = competitionFixturePageState({
  data: leagueFixture,
  failed: false,
  refused: false,
  retry,
  generate: source("league", { timeZone: "Europe/Madrid" }),
  canEdit: true,
});

/** Previews answer with a fixture of the requested shape; nothing is saved. */
const commands: FixtureCommands = {
  generate: async () => undefined,
  preview: async (body) => {
    const shown = body.groups
      ? groupsKnockoutFixture
      : body.playoffs
        ? leaguePlayoffsFixture
        : body.swiss
          ? swissFixture
          : leagueFixture;
    return { fixture: shown.fixture!, teams: shown.teams };
  },
  editEncounter: async () => undefined,
  withdraw: async () => undefined,
  closeRound: async () => undefined,
};

const lockedCommands: FixtureCommands = {
  ...commands,
  editEncounter: async () => {
    throw new FutrobApiError({
      status: 409,
      body: {
        code: "scheduling.fixture_encounter_not_editable",
        messageKey: "errors.scheduling.fixture_encounter_not_editable",
      },
    });
  },
};

const STATES: Record<Scenario, CompetitionFixturePageState> = {
  league: competitionFixturePageState({
    data: leagueFixture,
    failed: false,
    refused: false,
    retry,
  }),
  leaguePlayoffs: competitionFixturePageState({
    data: leaguePlayoffsFixture,
    failed: false,
    refused: false,
    retry,
  }),
  longLeague: competitionFixturePageState({
    data: longLeagueFixture,
    failed: false,
    refused: false,
    retry,
  }),
  knockout: competitionFixturePageState({
    data: groupsKnockoutFixture,
    failed: false,
    refused: false,
    retry,
  }),
  stale: competitionFixturePageState({ data: leagueFixture, failed: true, refused: false, retry }),
  empty: competitionFixturePageState({ data: noFixture, failed: false, refused: false, retry }),
  loading: { kind: "loading" },
  notFound: { kind: "not_found" },
  error: { kind: "error", retry },
  swiss: competitionFixturePageState({
    data: swissFixture,
    failed: false,
    refused: false,
    retry,
  }),
  swissManage: competitionFixturePageState({
    data: swissFixture,
    failed: false,
    refused: false,
    retry,
    canManageSwiss: true,
  }),
  manage: manageState,
  manageLocked: manageState,
  generateLeague: generateState(source("league", { teamCount: 4 })),
  generateKnockout: generateState(source("knockout", { teamCount: 6 })),
  generateGroups: generateState(source("groups-knockout")),
  generateLeaguePlayoffs: generateState(source("league-playoffs")),
  generateSwiss: generateState(source("swiss")),
  unpublished: generateState(source("league", { status: "draft" })),
  needsTeams: generateState(source("league", { teamCount: 1 })),
};

const NOW: Partial<Record<Scenario, Date>> = {
  leaguePlayoffs: LEAGUE_PLAYOFFS_NOW,
  longLeague: LONG_LEAGUE_NOW,
};

type StoryArgs = {
  readonly scenario: Scenario;
  readonly locale: Locale;
  readonly initialView: FixtureCalendarViewKind;
  /** Render inside a frame shaped like the authenticated shell. */
  readonly inShell?: boolean;
};

function FixtureStory({ initialView, inShell = false, locale, scenario }: StoryArgs) {
  const router = useMemo(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const fixtureRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/fixture",
      validateSearch: fixtureCalendarSearchSchema,
      component: () => (
        <CompetitionFixturePageView
          commands={scenario === "manageLocked" ? lockedCommands : commands}
          competitionId="competition-1"
          initialView={initialView}
          now={NOW[scenario] ?? FIXTURE_CALENDAR_NOW}
          organizationId="org-1"
          state={STATES[scenario]}
        />
      ),
    });
    const encounterRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId/encounters/$encounterId",
      component: () => <p>Enfrentamiento</p>,
    });
    return createRouter({
      routeTree: rootRoute.addChildren([fixtureRoute, encounterRoute]),
      history: createMemoryHistory({
        initialEntries: ["/orgs/org-1/competitions/competition-1/fixture"],
      }),
    });
  }, [initialView, scenario]);
  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      {inShell ? (
        <div {...applyProps(undefined, undefined, styles.shell)}>
          <div aria-hidden="true" {...applyProps(undefined, undefined, styles.shellBar)} />
          <div data-testid="shell-main" {...applyProps(undefined, undefined, styles.shellMain)}>
            <RouterProvider router={router} />
          </div>
        </div>
      ) : (
        <div {...applyProps(undefined, undefined, styles.frame)}>
          <RouterProvider router={router} />
        </div>
      )}
    </I18nProvider>
  );
}

const SCENARIOS = [
  "league",
  "leaguePlayoffs",
  "longLeague",
  "knockout",
  "stale",
  "empty",
  "loading",
  "notFound",
  "error",
  "swiss",
  "swissManage",
  "manage",
  "manageLocked",
  "generateLeague",
  "generateKnockout",
  "generateGroups",
  "generateLeaguePlayoffs",
  "generateSwiss",
  "unpublished",
  "needsTeams",
] satisfies Scenario[];

const meta = {
  title: "Product/Competition/Fixture",
  parameters: { layout: "fullscreen" },
  args: { scenario: "league", locale: "es", initialView: "agenda" },
  argTypes: {
    scenario: { control: "select", options: SCENARIOS },
    locale: { control: "inline-radio", options: ["es", "en"] },
    initialView: { control: "inline-radio", options: ["agenda", "month", "rounds"] },
  },
  render: (args) => (
    <FixtureStory key={`${args.scenario}-${args.locale}-${args.initialView}`} {...args} />
  ),
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

const narrow = { viewport: { value: "mobile1" } };

export const Playground: Story = {
  args: { scenario: "leaguePlayoffs", locale: "es", initialView: "agenda" },
};

export const LeaguePlayoffsAgenda: Story = {
  name: "Liga y Playoffs · Agenda",
  args: { scenario: "leaguePlayoffs", initialView: "agenda" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "18 enfrentamientos en 7 fechas",
    );
    await expect(canvas.getByText("Horarios en America/Lima")).toBeVisible();
    // Shared round & match count are lifted to the day heading instead of repeated per row.
    await expect(
      canvas.getByText("Liga · Jornada 1 · 3 enfrentamientos · 1 partido"),
    ).toBeVisible();
    await expect(canvas.getByText("Playoffs · Final · 1 enfrentamiento · 1 partido")).toBeVisible();
    const jump = canvas.getByRole("navigation", { name: "Saltar a una fecha del calendario" });
    await expect(within(jump).getByRole("link", { name: /Jornada 5/ })).toHaveAttribute(
      "href",
      "#fixture-day-2026-07-05",
    );
    await expect(within(jump).getByRole("link", { name: /Final/ })).toHaveAttribute(
      "href",
      "#fixture-day-2026-07-19",
    );
  },
};

/** A laptop-height window: the Agenda index of a 30-date league must scroll on its own. */
const shortLaptop = {
  viewport: {
    options: {
      shortLaptop: {
        name: "Portátil bajo (1280 × 720)",
        styles: { width: "1280px", height: "720px" },
        type: "desktop",
      },
    },
  },
};

export const LongLeagueAgendaIndex: Story = {
  name: "Liga larga · Índice de la Agenda",
  args: { scenario: "longLeague", initialView: "agenda", inShell: true },
  parameters: { ...shortLaptop, a11y: { test: "error" } },
  globals: { viewport: { value: "shortLaptop", isRotated: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const jump = await canvas.findByRole("navigation", {
      name: "Saltar a una fecha del calendario",
    });
    const links = within(jump).getAllByRole("link");
    await expect(links).toHaveLength(30);
    const last = links.at(-1);
    if (!last) throw new Error("The jump index has no links");
    await expect(last).toHaveAttribute("href", "#fixture-day-2027-02-21");

    // Inside the shell the page scrolls in #app-main, below the command bar. A short scroll
    // there pins the index; from then on, scrolling only the index reaches its last shortcut
    // while the Agenda still shows its first dates.
    const main = canvas.getByTestId("shell-main");
    const aside = jump.closest("aside");
    if (!aside) throw new Error("The jump index is not inside its aside");
    const mainBox = main.getBoundingClientRect();
    main.scrollTop = aside.getBoundingClientRect().top - mainBox.top;
    // Pinned at #app-main's 1.5rem padding plus the index's 1.25rem sticky offset.
    await waitFor(() =>
      expect(aside.getBoundingClientRect().top - mainBox.top).toBeLessThanOrEqual(48),
    );
    const mainScroll = main.scrollTop;
    await expect(mainScroll).toBeLessThan(400);
    await expect(window.scrollY).toBe(0);
    await expect(aside.getBoundingClientRect().bottom).toBeLessThanOrEqual(mainBox.bottom);
    await expect(jump.scrollHeight).toBeGreaterThan(jump.clientHeight);
    jump.scrollTop = jump.scrollHeight;
    await waitFor(() => expect(jump.scrollTop).toBeGreaterThan(0));
    await expect(main.scrollTop).toBe(mainScroll);
    const linkBox = last.getBoundingClientRect();
    await expect(linkBox.top).toBeGreaterThanOrEqual(mainBox.top);
    await expect(linkBox.bottom).toBeLessThanOrEqual(mainBox.bottom);

    // The shortcut is the topmost element at its own centre, so a pointer reaches it.
    // (Following the hash would navigate the test runner's frame, so it is not clicked.)
    const hit = document.elementFromPoint(
      linkBox.left + linkBox.width / 2,
      linkBox.top + linkBox.height / 2,
    );
    await expect(hit && last.contains(hit)).toBe(true);
    const target = canvas.getByRole("heading", { level: 2, name: "domingo, 21 de febrero" });
    await expect(target.closest("#fixture-day-2027-02-21")).not.toBeNull();
  },
};

export const LeaguePlayoffsMonth: Story = {
  name: "Liga y Playoffs · Mes",
  args: { scenario: "leaguePlayoffs", initialView: "month" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Julio de 2026" })).toBeVisible();
    await expect(canvas.getByText("3 fechas con partidos")).toBeVisible();
    const sunday = canvas.getByRole("button", { name: "domingo, 5 de julio: 3 enfrentamientos" });
    await expect(sunday).toHaveAttribute("aria-pressed", "true");
    await expect(sunday).toHaveTextContent("+1 más");
    // The day opens in a dialog (portalled to the body), with the shared context lifted
    // into its description.
    await userEvent.click(sunday);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole("dialog", {
      name: "domingo, 5 de julio",
    });
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(
      within(dialog).getByText("Liga · Jornada 5 · 3 enfrentamientos · 1 partido · America/Lima"),
    ).toBeVisible();
  },
};

export const LeaguePlayoffsRounds: Story = {
  name: "Liga y Playoffs · Jornadas",
  args: { scenario: "leaguePlayoffs", initialView: "rounds" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { level: 2, name: "Liga" })).toBeVisible();
    await expect(canvas.getByText("5 jornadas")).toBeVisible();
    await expect(canvas.getByRole("heading", { level: 2, name: "Playoffs" })).toBeVisible();
    await expect(canvas.getByText("2 jornadas")).toBeVisible();
    await expect(canvas.getByText("Próxima")).toBeVisible();
  },
};

export const Agenda: Story = {
  name: "Agenda",
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("tab", { name: "Agenda" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(canvas.getByRole("tab", { name: "Calendario" })).toBeVisible();
    await expect(canvas.getByText("Horarios en Europe/Madrid")).toBeVisible();
    await expect(
      canvas.getByRole("heading", { level: 2, name: "lunes, 9 de noviembre" }),
    ).toBeVisible();
    // 23:15 UTC on the 13th is listed on Saturday the 14th in Madrid.
    await expect(
      canvas.getByRole("heading", { level: 2, name: "sábado, 14 de noviembre" }),
    ).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent("12 enfrentamientos en 7 fechas");
    const row = canvas.getByRole("link", {
      name: "Abrir Atlas FC vs Norte United, lunes, 9 de noviembre, 21:00",
    });
    await userEvent.click(row);
    await expect(await canvas.findByText("Enfrentamiento")).toBeVisible();
  },
};

export const Month: Story = {
  name: "Calendario mensual",
  args: { initialView: "month" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Noviembre de 2026" })).toBeVisible();
    // Opens on the next date.
    await expect(
      canvas.getByRole("button", { name: "lunes, 9 de noviembre: 2 enfrentamientos" }),
    ).toHaveAttribute("aria-pressed", "true");
    const busy = canvas.getByRole("button", { name: "lunes, 16 de noviembre: 3 enfrentamientos" });
    await expect(busy).toHaveTextContent("+1 más");
    // A day opens its Encounters in a dialog; closing it keeps the reader on the month.
    await userEvent.click(busy);
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", { name: "lunes, 16 de noviembre" });
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(
      within(dialog).getByRole("link", {
        name: "Abrir Rayo Esports vs Unión Club, lunes, 16 de noviembre, 21:30",
      }),
    ).toBeVisible();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await expect(canvas.getByRole("heading", { name: "Noviembre de 2026" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Mes siguiente" }));
    await expect(canvas.getByRole("heading", { name: "Diciembre de 2026" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: /^martes, 1 de diciembre:/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Mes siguiente" }));
    await expect(canvas.getByText("No hay enfrentamientos este mes.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Ver Diciembre de 2026" }));
    await expect(canvas.getByRole("heading", { name: "Diciembre de 2026" })).toBeVisible();
  },
};

export const RoundsEnglish: Story = {
  name: "Jornadas · EN",
  args: { locale: "en", initialView: "rounds" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 2, name: "League" })).toBeVisible();
    for (const round of ["Matchday 1", "Matchday 2", "Matchday 3"]) {
      await expect(canvas.getByRole("heading", { level: 3, name: round })).toBeVisible();
    }
    await expect(canvas.getByText("Up next")).toBeVisible();
    await expect(canvas.getByRole("region", { name: "League rounds" })).toBeVisible();
  },
};

export const FilteredEmpty: Story = {
  name: "Filtros sin resultados",
  args: { scenario: "knockout" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("combobox", { name: "Equipo" }));
    await userEvent.click(await page.findByRole("option", { name: "Cuervos FC" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("2 enfrentamientos en 2 fechas");
    await userEvent.click(canvas.getByRole("combobox", { name: "Ronda" }));
    await userEvent.click(await page.findByRole("option", { name: "Eliminación · Final" }));
    await expect(
      canvas.getByRole("heading", { name: "Sin enfrentamientos con estos filtros" }),
    ).toBeVisible();
    const [reset] = canvas.getAllByRole("button", { name: "Limpiar filtros" });
    if (!reset) throw new Error("reset expected");
    await userEvent.click(reset);
    await expect(canvas.getByRole("status")).toHaveTextContent("7 enfrentamientos en 4 fechas");
    await expect(canvas.getByRole("combobox", { name: "Equipo" })).toHaveFocus();
  },
};

export const OpenSlots: Story = {
  name: "Plazas por definir",
  args: { scenario: "knockout" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Horarios en America/Lima")).toBeVisible();
    await expect(canvas.getAllByText("Equipo no disponible").length).toBeGreaterThan(0);
    await expect(canvas.getByText("Ganador de la semifinal 1")).toBeVisible();
    await expect(canvas.getAllByText("1.º del grupo A").length).toBeGreaterThan(0);
  },
};

export const NarrowAgenda: Story = {
  name: "Agenda · 320",
  globals: narrow,
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("tab", { name: "Agenda" })).toBeVisible();
    await expect(canvas.getByRole("tab", { name: "Jornadas" })).toBeVisible();
    await expect(canvas.queryByRole("tab", { name: "Calendario" })).toBeNull();
  },
};

export const NarrowFallsBackToAgenda: Story = {
  name: "Calendario en móvil → Agenda",
  args: { initialView: "month" },
  globals: narrow,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("tab", { name: "Agenda" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(canvas.queryByRole("heading", { name: "Noviembre de 2026" })).toBeNull();
    await expect(
      canvas.getByRole("heading", { level: 2, name: "lunes, 9 de noviembre" }),
    ).toBeVisible();
  },
};

export const NarrowRoundsEnglish: Story = {
  name: "Jornadas · EN 320",
  args: { locale: "en", initialView: "rounds" },
  globals: narrow,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 3, name: "Matchday 1" })).toBeVisible();
    await expect(canvas.queryByRole("tab", { name: "Calendar" })).toBeNull();
  },
};

export const Stale: Story = {
  name: "Última lectura",
  args: { scenario: "stale" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("No pudimos actualizar el calendario. Ves la última lectura correcta."),
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", {
        name: "Abrir Atlas FC vs Norte United, lunes, 9 de noviembre, 21:00",
      }),
    ).toBeVisible();
  },
};

export const Empty: Story = {
  name: "Sin calendario",
  args: { scenario: "empty" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Aún no hay calendario" })).toBeVisible();
    await expect(canvas.queryByRole("link")).toBeNull();
    await expect(canvas.queryByRole("tablist")).toBeNull();
  },
};

export const Loading: Story = {
  name: "Cargando",
  args: { scenario: "loading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("status", { name: "Cargando el calendario" });
    await expect(status).toHaveTextContent("Cargando el calendario");
    await expect(status.closest("[aria-busy='true']")).not.toBeNull();
    await expect(canvas.getByText("Agenda")).toBeVisible();
    await expect(canvas.getByText("Jornadas")).toBeVisible();
    await expect(canvas.queryByRole("tab")).toBeNull();
    await expect(canvas.queryByRole("tablist")).toBeNull();
    await expect(canvas.queryByRole("combobox")).toBeNull();
    await expect(canvas.queryByRole("link")).toBeNull();
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvasElement.querySelectorAll("[data-slot='skeleton']").length).toBeGreaterThan(
      10,
    );
    await userEvent.tab();
    await expect(canvasElement.ownerDocument.activeElement?.closest("[data-slot='skeleton']")).toBe(
      null,
    );
    // Chromium makes overflowing scrollers keyboard-focusable. Force the decorative
    // index to overflow and confirm it still cannot take focus while loading.
    const index = canvasElement.querySelector<HTMLElement>("[data-slot='fixture-index-skeleton']");
    await expect(index).not.toBeNull();
    index!.style.maxHeight = "2rem";
    index!.style.overflowY = "auto";
    await expect(index!.scrollHeight).toBeGreaterThan(index!.clientHeight);
    index!.focus();
    await expect(canvasElement.ownerDocument.activeElement).not.toBe(index);
  },
};

export const LoadingNarrow: Story = {
  name: "Cargando · 320",
  args: { scenario: "loading" },
  globals: narrow,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("status", { name: "Cargando el calendario" }),
    ).toHaveTextContent("Cargando el calendario");
    await expect(canvas.getByText("Agenda")).toBeVisible();
    await expect(canvas.getByText("Jornadas")).toBeVisible();
    await expect(canvas.queryByRole("tab")).toBeNull();
    await expect(canvas.queryByRole("combobox")).toBeNull();
  },
};

export const NotFound: Story = { name: "No disponible", args: { scenario: "notFound" } };

export const LoadError: Story = { name: "Error", args: { scenario: "error" } };

export const Swiss: Story = {
  name: "Suizo · espectador",
  args: { scenario: "swiss" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Fase suiza" })).toBeVisible();
    await expect(canvas.getByText("Rondas emparejadas: 2 de 4")).toBeVisible();
    await expect(canvas.getByText("Se empareja cuando se oficialice la ronda 2")).toBeVisible();
    await expect(canvas.getByText("Sur United descansa").closest("a")).toBeNull();
    await expect(canvas.getByText("No disputado").closest("a")).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Retirar equipo" })).toBeNull();
  },
};

export const SwissEnglishNarrow: Story = {
  name: "Suizo · EN 360",
  args: { scenario: "swissManage", locale: "en" },
  globals: narrow,
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Swiss stage" })).toBeVisible();
    await expect(canvas.getByText("Maderas FC has a bye")).toBeVisible();
    const close = canvas.getByRole("button", { name: "Close round without result" });
    await expect(close.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};

export const SwissWithdrawDialog: Story = {
  name: "Suizo · retirar equipo",
  args: { scenario: "swissManage" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Retirar equipo" }));
    const body = within(canvasElement.ownerDocument.body);
    const popup = await body.findByRole("alertdialog");
    await waitFor(() => expect(popup).toBeVisible());
    const dialog = within(popup);
    await userEvent.click(dialog.getByRole("button", { name: "Confirmar retirada" }));
    await waitFor(() => expect(dialog.getByText("Selecciona el equipo.")).toBeVisible());
    await userEvent.click(dialog.getByRole("combobox", { name: "Equipo" }));
    await userEvent.click(await body.findByRole("option", { name: "Sur United" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Motivo" }), "Abandona el torneo");
    await userEvent.click(dialog.getByRole("button", { name: "Confirmar retirada" }));
    await waitFor(() => expect(canvas.getByText("Sur United queda retirado.")).toBeVisible());
    await waitFor(() => expect(body.queryByRole("alertdialog")).toBeNull(), { timeout: 5_000 });
  },
};

export const SwissCloseDialog: Story = {
  name: "Suizo · cerrar ronda",
  args: { scenario: "swissManage" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Cerrar ronda sin resultado" }));
    const body = within(canvasElement.ownerDocument.body);
    const dialog = within(await body.findByRole("alertdialog"));
    await waitFor(() =>
      expect(
        dialog.getByRole("heading", { name: "Cerrar la ronda 2 sin resultado" }),
      ).toBeVisible(),
    );
    await expect(dialog.getByText(/nadie suma puntos/)).toBeVisible();
  },
};

const page = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);
const setStart = (canvas: ReturnType<typeof within>, label: string, value: string) =>
  fireEvent.change(canvas.getByLabelText(label), { target: { value } });

export const GenerateLeaguePreview: Story = {
  name: "Generar · liga con vista previa",
  args: { scenario: "generateLeague" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Genera el calendario" })).toBeVisible();
    await expect(canvas.getByRole("checkbox", { name: "Ida y vuelta" })).toBeVisible();
    setStart(canvas, "Inicio de la ronda 1", "2030-01-15T20:00");
    await userEvent.click(canvas.getByRole("button", { name: "Ver vista previa" }));
    const preview = await canvas.findByRole("region", { name: "Calendario de la vista previa" });
    await expect(preview).toBeVisible();
    await expect(canvas.getByText(/Aún no se guardó nada/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Generar calendario" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Cambiar datos" }));
    await expect(
      canvas.queryByRole("region", { name: "Calendario de la vista previa" }),
    ).toBeNull();
  },
};

export const GenerateGroupsKnockout: Story = {
  name: "Generar · grupos y eliminación",
  args: { scenario: "generateGroups" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Número de grupos")).toHaveValue(2);
    await expect(canvas.getByLabelText("Clasificados por grupo")).toHaveValue(2);
    await expect(canvas.getByText("Entre 2 y 4, con al menos 2 equipos por grupo.")).toBeVisible();
    setStart(canvas, "Inicio de la ronda 1", "2030-01-15T20:00");
    await userEvent.click(canvas.getByRole("button", { name: "Ver vista previa" }));
    await expect(await canvas.findByRole("heading", { level: 4, name: "Grupos" })).toBeVisible();
  },
};

export const GenerateLeaguePlayoffs: Story = {
  name: "Generar · liga y playoffs",
  args: { scenario: "generateLeaguePlayoffs" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Equipos en playoffs")).toHaveValue(4);
    await expect(canvas.queryByLabelText("Número de grupos")).toBeNull();
  },
};

export const GenerateKnockout: Story = {
  name: "Generar · eliminación directa · 320",
  args: { scenario: "generateKnockout" },
  globals: narrow,
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/algunos pasan la primera ronda con descanso/)).toBeVisible();
    await expect(canvas.queryByRole("checkbox", { name: "Ida y vuelta" })).toBeNull();
    const submit = canvas.getByRole("button", { name: "Ver vista previa" });
    await expect(submit.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};

export const GenerateSwiss: Story = {
  name: "Generar · suizo",
  args: { scenario: "generateSwiss", locale: "en" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("checkbox")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Preview" }));
    await expect(await canvas.findByText("Enter a future date and time.")).toBeVisible();
  },
};

export const Unpublished: Story = {
  name: "Generar · competición sin publicar",
  args: { scenario: "unpublished" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("Publica la competición para generar su calendario."),
    ).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Ver vista previa" })).toBeNull();
  },
};

export const NeedsTeams: Story = {
  name: "Generar · faltan equipos",
  args: { scenario: "needsTeams" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Aún no hay calendario" })).toBeVisible();
    await expect(canvas.getByText(/al menos 2 equipos aprobados/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Ver vista previa" })).toBeNull();
  },
};

export const Regenerate: Story = {
  name: "Organizador · regenerar calendario",
  args: { scenario: "manage" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Regenerar calendario" }));
    await expect(canvas.getByText(/reemplaza al actual con sus fechas y cruces/)).toBeVisible();
    setStart(canvas, "Inicio de la ronda 1", "2030-01-15T20:00");
    await userEvent.click(canvas.getByRole("button", { name: "Ver vista previa" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Reemplazar calendario" }));
    const dialog = await page(canvasElement).findByRole("alertdialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(within(dialog).getByText(/No se puede deshacer/)).toBeVisible();
  },
};

export const EditEncounter: Story = {
  name: "Organizador · editar enfrentamiento",
  args: { scenario: "manage" },
  parameters: { a11y: { test: "error" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Editar Atlas FC contra Norte United" });
    await expect(trigger.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await userEvent.click(trigger);
    const popup = await page(canvasElement).findByRole("dialog");
    await waitFor(() => expect(popup).toBeVisible());
    const dialog = within(popup);
    await expect(dialog.getByLabelText("Fecha y hora")).toHaveValue("2026-11-09T21:00");
    await expect(dialog.getByRole("combobox", { name: "Local" })).toBeVisible();
    fireEvent.change(dialog.getByLabelText("Fecha y hora"), {
      target: { value: "2026-11-09T22:30" },
    });
    await userEvent.type(dialog.getByRole("textbox", { name: "Motivo" }), "Cancha ocupada");
    await userEvent.click(dialog.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(canvas.getByText("Enfrentamiento actualizado.")).toBeVisible());
  },
};

export const EditLocked: Story = {
  name: "Organizador · enfrentamiento no editable",
  args: { scenario: "manageLocked" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Editar Atlas FC contra Norte United" }),
    );
    const dialog = within(await page(canvasElement).findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Fecha y hora"), {
      target: { value: "2026-11-09T22:30" },
    });
    await userEvent.type(dialog.getByRole("textbox", { name: "Motivo" }), "Cancha ocupada");
    await userEvent.click(dialog.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(canvas.getByText(/ya tiene una selección o un resultado oficial/)).toBeVisible(),
    );
  },
};
