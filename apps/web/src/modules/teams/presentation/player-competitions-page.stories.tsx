import { configureCompetitionsStory } from "@/modules/competitions/presentation/competitions-story-client.ts";
import {
  accessibleCompetitionFixture,
  nextEncounterFixture,
} from "@/modules/player-home/presentation/player-home-page.fixtures.ts";
import type { PlayerCompetitionsSearch } from "./player-competitions-model.ts";
import { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { PlayerCompetitionsExplorePage } from "@/modules/competitions/presentation/explore/explore-competitions-page.tsx";
import type { ExploreCompetitionsSearch } from "@/modules/competitions/presentation/explore/explore-search.ts";
import type { PlayerStoryState } from "./player-story-client.ts";
import {
  playerTeamMembershipFixture,
  playerProfileFixture,
  playerTeamsFixture,
  readyPlayerProfileFixture,
} from "./player-story-fixtures.ts";
import { PlayerCompetitionsPage } from "./player-competitions-page.tsx";
import { PlayerStoryShell, PlayerStoryStub, type PlayerStoryRoute } from "./player-story-shell.tsx";

function ExploreStoryRoute() {
  const [search, setSearch] = useState<ExploreCompetitionsSearch>({});
  return <PlayerCompetitionsExplorePage onSearchChange={setSearch} search={search} />;
}

const SCENARIO_IDS = ["ready", "empty", "emptyMultipleClubs", "loading", "error"] as const;

type ScenarioId = (typeof SCENARIO_IDS)[number];

type StoryArgs = {
  readonly scenario: ScenarioId;
};

function scenarioState(id: ScenarioId): PlayerStoryState {
  const rest = {
    addGameAccount: "success" as const,
    setActiveTeam: "success" as const,
    acceptRosterInvitation: "success" as const,
    rosterInvitations: { invitations: [] },
    respondToRosterInvitation: "success" as const,
  };
  switch (id) {
    case "ready":
      return {
        ...rest,
        profile: playerProfileFixture(),
        teams: playerTeamsFixture({
          teams: [
            ...playerTeamsFixture().teams,
            playerTeamMembershipFixture({
              active: false,
              competitionName: "Supercopa Andina",
              membership: { competitionId: "supercopa", id: "m3" },
            }),
            playerTeamMembershipFixture({
              active: false,
              competitionName: "Copa del Pacífico",
              membership: { competitionId: "pacifico", id: "m4" },
            }),
          ],
        }),
        nextEncounter: {
          encounter: nextEncounterFixture({
            competition: {
              id: "liga-nocturna",
              organizationId: "org-liga-nocturna",
              name: "Liga Nocturna",
              timeZone: "America/Lima",
            },
            home: { teamId: "team-cuervos", name: "Cuervos FC", externalClub: null },
          }),
        },
      };
    case "empty":
      return {
        ...rest,
        profile: playerProfileFixture(),
        teams: playerTeamsFixture({ teams: [], activeRosterMembershipId: null }),
      };
    case "emptyMultipleClubs":
      return {
        ...rest,
        profile: readyPlayerProfileFixture(),
        teams: playerTeamsFixture({ teams: [], activeRosterMembershipId: null }),
      };
    case "loading":
      return { ...rest, profile: playerProfileFixture(), teams: "pending" };
    case "error":
      return { ...rest, profile: playerProfileFixture(), teams: "error" };
    default: {
      const _exhaustive: never = id;
      return _exhaustive;
    }
  }
}

function MineStoryRoute() {
  const [search, setSearch] = useState<PlayerCompetitionsSearch>({});
  return <PlayerCompetitionsPage search={search} onSearchChange={setSearch} />;
}
const COMPETITION_ROUTES: readonly PlayerStoryRoute[] = [
  { path: "/player/competitions", component: MineStoryRoute },
  { path: "/player/competitions/explore", component: ExploreStoryRoute },
  {
    path: "/player/game-accounts",
    component: () => <PlayerStoryStub label="Datos de juego (stub de Storybook)" />,
  },
];

function CompetitionsStoryShell({
  initialPath = "/player/competitions",
  scenario,
}: {
  readonly initialPath?: string;
  readonly scenario: ScenarioId;
}) {
  const state = useMemo(() => {
    const next = scenarioState(scenario);
    const presets = ["cup", "league", "supercup", "groups"] as const;
    configureCompetitionsStory({
      competitions: {
        competitions:
          scenario === "ready" && typeof next.teams === "object"
            ? next.teams.teams.map(({ team, membership, competitionName }, index) =>
                accessibleCompetitionFixture({
                  id: membership.competitionId,
                  organizationId: team.organizationId,
                  name: competitionName ?? undefined,
                  status: index < 2 ? "published" : "finished",
                  format: index === 1 ? "league" : "knockout",
                  cover: { kind: "preset", preset: presets[index] ?? "cup" },
                }),
              )
            : [],
      },
    });
    return next;
  }, [scenario]);
  return (
    <PlayerStoryShell
      initialPath={initialPath}
      liveRegion
      routes={COMPETITION_ROUTES}
      state={state}
    />
  );
}

const meta = {
  title: "Product/Player/Competitions/Mine",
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
  render: (args) => <CompetitionsStoryShell key={args.scenario} {...args} />,
};

export const Ready: Story = {
  name: "Ready",
  args: { scenario: "ready" },
  render: (args) => <CompetitionsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Mis competiciones" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Explorar competiciones" })).toHaveAttribute(
      "href",
      "/player/competitions/explore",
    );
    await expect(await canvas.findByText("Copa Invierno")).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Copa Invierno.*Fera Enjaulada/ })).toBeVisible();
    await expect(canvas.getByText("Liga Nocturna")).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: /Liga Nocturna.*Cuervos FC.*Capitán/ }),
    ).toHaveAttribute("href", "/player/competitions/liga-nocturna/matches");
    const query = canvas.getByRole("searchbox");
    await userEvent.type(query, "pacifico");
    await expect(canvas.getByText("Copa del Pacífico")).toBeVisible();
    await expect(canvas.queryByText("Ver partido")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Limpiar filtros" }));
    await userEvent.click(canvas.getByRole("tab", { name: /Finalizadas/ }));
    await expect(canvas.queryByText("Copa Invierno")).toBeNull();
    await expect(canvas.getByText("Supercopa Andina")).toBeVisible();
    await expect(canvas.queryByText(/copa-invierno/)).toBeNull();
    await expect(canvas.queryByText(/liga-nocturna/)).toBeNull();
  },
};

export const Empty: Story = {
  name: "Empty",
  args: { scenario: "empty" },
  render: (args) => <CompetitionsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Encuentra tu primera competición" }),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Explorar competiciones" })).toHaveAttribute(
      "href",
      "/player/competitions/explore",
    );
    await expect(canvas.queryByRole("link", { name: "Cambiar club" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Aceptar invitación" })).toBeNull();
  },
};

export const EmptyMultipleClubs: Story = {
  name: "Empty with clubs",
  args: { scenario: "emptyMultipleClubs" },
  render: (args) => <CompetitionsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Encuentra tu primera competición" }),
    ).toBeVisible();
    const switchClub = await canvas.findByRole("link", { name: "Cambiar club" });
    await expect(switchClub).toHaveAttribute("href", "/player/game-accounts");
    await expect(
      canvas.getByText("Elige otro club en Datos de juego.", { exact: false }),
    ).toBeVisible();
  },
};

function hoverSelectorsMatching(element: Element): string[] {
  const matches: string[] = [];
  const visit = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        for (const selector of rule.selectorText.split(",")) {
          if (!selector.includes(":hover")) continue;
          if (element.matches(selector.replaceAll(":hover", ""))) matches.push(selector.trim());
        }
      } else if ("cssRules" in rule) {
        visit((rule as CSSGroupingRule).cssRules);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      visit(sheet.cssRules);
    } catch {
      // Cross-origin stylesheets cannot be read; product styles are same-origin.
    }
  }
  return matches;
}

export const Loading: Story = {
  name: "Loading",
  args: { scenario: "loading" },
  render: (args) => <CompetitionsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = canvas.getByRole("status");
    await expect(canvas.getByRole("main")).not.toHaveAttribute("aria-busy");
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    await expect(canvasElement.querySelector("[aria-busy='true']")).not.toBeNull();
    await waitFor(() => {
      expect(status).toHaveTextContent("Cargando competiciones…");
    });
    await expect(canvas.getByRole("heading", { name: "Mis competiciones" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Explorar competiciones" })).toHaveAttribute(
      "href",
      "/player/competitions/explore",
    );
    await expect(canvasElement.querySelectorAll("[data-slot='skeleton']").length).toBe(6);
    await expect(canvas.queryByText("Copa Invierno")).toBeNull();
    await expect(canvas.queryByRole("link", { name: /Copa Invierno/ })).toBeNull();
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Explorar competiciones" })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Explorar competiciones" })).not.toHaveFocus();
    await expect(canvasElement.querySelector("[data-slot='skeleton']")).not.toHaveFocus();

    const skeletonList = canvasElement.querySelector("[aria-busy='true'] ul");
    const skeletonRow = skeletonList?.querySelector("li > div") ?? null;
    const rowBars = skeletonRow?.querySelectorAll("[data-slot='skeleton']") ?? [];
    const view = canvasElement.ownerDocument.defaultView;
    await expect(skeletonList).not.toBeNull();
    await expect(skeletonRow).not.toBeNull();
    await expect(view).not.toBeNull();
    await expect(rowBars.length).toBe(2);
    if (skeletonList == null || skeletonRow == null || view == null) return;

    const listBg = view.getComputedStyle(skeletonList).backgroundColor;
    const rowBgBefore = view.getComputedStyle(skeletonRow).backgroundColor;

    const assertBarsDistinctFromRow = async () => {
      const rowBg = view.getComputedStyle(skeletonRow).backgroundColor;
      await expect(rowBg).toBe(rowBgBefore);
      for (const bar of rowBars) {
        const barBg = view.getComputedStyle(bar).backgroundColor;
        await expect(barBg).not.toBe(rowBg);
        await expect(barBg).not.toBe(listBg);
      }
    };

    await assertBarsDistinctFromRow();
    // Synthetic hover events never activate `:hover`, so assert on the stylesheet:
    // no `:hover` rule may target the decorative row or its list item.
    await expect(hoverSelectorsMatching(skeletonRow)).toEqual([]);
    await expect(hoverSelectorsMatching(skeletonRow.parentElement!)).toEqual([]);
  },
};

export const LoadingMobile: Story = {
  name: "Loading mobile",
  args: { scenario: "loading" },
  globals: { viewport: { value: "mobile1", isRotated: false } },
  render: (args) => <CompetitionsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = canvas.getByRole("status");
    await expect(canvas.getByRole("main")).not.toHaveAttribute("aria-busy");
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    await waitFor(() => {
      expect(status).toHaveTextContent("Cargando competiciones…");
    });
    await expect(canvas.getByRole("button", { name: "Explorar competiciones" })).toBeVisible();
    await expect(canvasElement.querySelector("[data-slot='skeleton']")).not.toBeNull();
    await expect(canvasElement.ownerDocument.defaultView?.innerWidth).toBe(320);
  },
};

export const ErrorState: Story = {
  name: "Error",
  args: { scenario: "error" },
  render: (args) => <CompetitionsStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        "No se pudieron cargar las competiciones. Comprueba la conexión e inténtalo de nuevo.",
      ),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(
      canvas.queryByRole("heading", { name: "Encuentra tu primera competición" }),
    ).toBeNull();
  },
};

export const Mobile: Story = {
  name: "Mobile",
  args: { scenario: "ready" },
  globals: { viewport: { value: "mobile1", isRotated: false } },
  render: (args) => <CompetitionsStoryShell key={args.scenario} {...args} />,
};

export const EmptyMobile: Story = {
  name: "Empty mobile",
  args: { scenario: "empty" },
  globals: { viewport: { value: "mobile1", isRotated: false } },
  render: (args) => <CompetitionsStoryShell key={args.scenario} {...args} />,
};

export const Explore: Story = {
  name: "Explore header",
  args: { scenario: "ready" },
  render: (args) => (
    <CompetitionsStoryShell
      initialPath="/player/competitions/explore"
      key={args.scenario}
      {...args}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Explorar competiciones" }),
    ).toBeVisible();
    await expect(canvas.getByText("0 competiciones")).toBeVisible();
    await expect(canvas.getByRole("searchbox", { name: "Buscar por nombre" })).toBeVisible();
    await expect(canvas.getByText("Competiciones")).toBeVisible();
    await expect(canvas.getByText("Explorar")).toBeVisible();
  },
};
