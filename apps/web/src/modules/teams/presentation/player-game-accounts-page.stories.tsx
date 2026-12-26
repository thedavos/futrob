import { useMemo } from "react";
import { configureCompetitionsStory } from "@/modules/competitions/presentation/competitions-story-client.ts";
import { accessibleCompetitionFixture } from "@/modules/player-home/presentation/player-home-page.fixtures.ts";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { PlayerStoryState } from "./player-story-client.ts";
import {
  playerProfileFixture,
  playerTeamsFixture,
  readyPlayerProfileFixture,
} from "./player-story-fixtures.ts";
import { PlayerGameAccountsPage } from "./player-game-accounts-page.tsx";
import { PlayerStoryShell, PlayerStoryStub, type PlayerStoryRoute } from "./player-story-shell.tsx";

const SCENARIO_IDS = [
  "empty",
  "manualOnly",
  "ready",
  "single",
  "clubsOnly",
  "noClub",
  "loading",
  "error",
] as const;

type ScenarioId = (typeof SCENARIO_IDS)[number];

type StoryArgs = {
  readonly scenario: ScenarioId;
};

function scenarioState(id: ScenarioId): PlayerStoryState {
  const rest = {
    teams: playerTeamsFixture({ teams: [], activeRosterMembershipId: null }),
    setActiveTeam: "success" as const,
    acceptRosterInvitation: "success" as const,
    rosterInvitations: { invitations: [] },
    respondToRosterInvitation: "success" as const,
  };
  switch (id) {
    case "empty":
    case "manualOnly":
      return { ...rest, profile: playerProfileFixture(), addGameAccount: "success" };
    case "ready":
      return { ...rest, profile: readyPlayerProfileFixture(), addGameAccount: "success" };
    case "single": {
      const profile = readyPlayerProfileFixture();
      return {
        ...rest,
        profile: { ...profile, externalClubs: profile.externalClubs.slice(0, 1) },
        addGameAccount: "success",
      };
    }
    case "clubsOnly": {
      const profile = readyPlayerProfileFixture();
      return {
        ...rest,
        profile: {
          ...profile,
          gameAccounts: [],
          externalClubs: profile.externalClubs.filter((club) => club.externalClubId !== "33021"),
        },
        addGameAccount: "success",
      };
    }
    case "noClub":
      return {
        ...rest,
        profile: { ...readyPlayerProfileFixture(), externalClubs: [] },
        addGameAccount: "success",
      };
    case "loading":
      return { ...rest, profile: "pending", addGameAccount: "success" };
    case "error":
      return { ...rest, profile: "error", addGameAccount: "success" };
    default: {
      const _exhaustive: never = id;
      return _exhaustive;
    }
  }
}

const GAME_DATA_ROUTES: readonly PlayerStoryRoute[] = [
  { path: "/player/game-accounts", component: PlayerGameAccountsPage },
  { path: "/invitations", component: () => <PlayerStoryStub label="Invitaciones" /> },
  {
    path: "/player",
    component: () => <PlayerStoryStub label="Espacio personal (stub de Storybook)" />,
  },
  {
    path: "/player/matches",
    component: () => <PlayerStoryStub label="Mis partidos (stub de Storybook)" />,
  },
  {
    path: "/player/statistics",
    component: () => <PlayerStoryStub label="Mis estadísticas (stub de Storybook)" />,
  },
];

function GameDataStoryShell({ scenario }: { readonly scenario: ScenarioId }) {
  const state = useMemo(() => {
    configureCompetitionsStory({
      competitions: {
        competitions:
          scenario === "manualOnly"
            ? [accessibleCompetitionFixture({ resultSource: "manual" })]
            : [],
      },
    });
    return scenarioState(scenario);
  }, [scenario]);
  return (
    <PlayerStoryShell initialPath="/player/game-accounts" routes={GAME_DATA_ROUTES} state={state} />
  );
}

const meta = {
  title: "Product/Player/Game accounts/Accounts",
  parameters: { layout: "fullscreen" },
  args: {
    scenario: "empty",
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
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
};

export const Empty: Story = {
  name: "Empty",
  args: { scenario: "empty" },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Datos de juego" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Actualizar datos" })).toBeNull();
    await expect(
      canvas.getByRole("heading", { name: "Registra tu identificador de EA" }),
    ).toBeVisible();
    await expect(
      canvas.getByText(
        "Elige tu plataforma y busca tu club para consultar tus partidos y estadísticas en Futrob.",
      ),
    ).toBeVisible();
    const register = canvas.getByRole("button", { name: "Empezar registro" });
    await expect(register).toBeEnabled();
    const steps = canvas.getByRole("navigation", { name: "Pasos del registro" });
    await expect(steps).toBeVisible();
    await expect(within(steps).getByText("Plataforma")).toBeVisible();
    await expect(within(steps).getByText("Club")).toBeVisible();
    await expect(within(steps).getByText("Identificador")).toBeVisible();
    await expect(canvas.queryByRole("listitem", { current: "step" })).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Identificador del jugador" })).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Mis clubes" })).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Mis partidos" })).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Mis estadísticas" })).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Añadir cuenta" })).toBeNull();
  },
};

export const ManualOnly: Story = {
  name: "Manual competitions only",
  args: { scenario: "manualOnly" },
  parameters: { a11y: { test: "error" } },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("No necesitas una cuenta de EA")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Conectar EA de todos modos" })).toBeVisible();
  },
};

export const HappyPath: Story = {
  name: "Happy path",
  args: { scenario: "empty" },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Registra tu identificador de EA" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Empezar registro" }));
    await expect(
      canvas.queryByText(
        "Elige tu plataforma y busca tu club para consultar tus partidos y estadísticas en Futrob.",
      ),
    ).toBeNull();
    await expect(
      canvas.getByRole("heading", { name: "Registra tu identificador de EA" }),
    ).toBeVisible();
    await expect(canvas.getByRole("listitem", { current: "step" })).toHaveTextContent("Plataforma");
    await userEvent.click(canvas.getByRole("radio", { name: "PlayStation" }));
    await userEvent.click(canvas.getByRole("button", { name: "Continuar" }));
    await expect(canvas.getByRole("listitem", { current: "step" })).toHaveTextContent("Club");
    await userEvent.type(await canvas.findByRole("textbox", { name: "Nombre del club" }), "Fera");
    await userEvent.click(canvas.getByRole("button", { name: "Buscar club" }));
    await userEvent.click(await canvas.findByRole("button", { name: /Fera Enjaulada/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Continuar" }));
    await expect(canvas.getByRole("listitem", { current: "step" })).toHaveTextContent(
      "Identificador",
    );
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "Identificador de EA" }),
      "davos282",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Registra tu identificador" }));
    await expect(
      await canvas.findByRole("region", { name: "Identificador del jugador" }),
    ).toBeVisible();
    await expect(canvas.getByText("davos282")).toBeVisible();
    await expect(canvas.getByText("PlayStation")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Mis clubes" })).toBeVisible();
    await expect(canvas.getByText("Fera Enjaulada")).toBeVisible();
    await expect(canvas.getByText("Club EA · ID 22110")).toBeVisible();
    await expect(canvas.getByRole("button", { name: /Añadir otro club/ })).toBeEnabled();
    await expect(canvas.getByRole("region", { name: "Fera Enjaulada" })).toHaveTextContent(
      "Club activo",
    );
    await expect(canvas.getByRole("link", { name: "Mis partidos" })).toHaveAttribute(
      "href",
      "/player/matches",
    );
    await expect(canvas.getByRole("link", { name: "Mis estadísticas" })).toHaveAttribute(
      "href",
      "/player/statistics",
    );
    await expect(canvas.queryByRole("heading", { name: "Otros clubes" })).toBeNull();
    await expect(
      canvas.queryByRole("heading", { name: "Registra tu identificador de EA" }),
    ).toBeNull();
    await expect(canvas.getByRole("button", { name: "Actualizar datos" })).toBeEnabled();
  },
};

export const LinkedAccounts: Story = {
  name: "Linked accounts",
  args: { scenario: "ready" },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Actualizar datos" })).toBeEnabled();
    await expect(canvas.getByText("davos282")).toBeVisible();
    await expect(canvas.getByText("PlayStation")).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: "Identificador del jugador" })).toBeNull();
    await expect(canvas.getByRole("region", { name: "Identificador del jugador" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Editar identificador" })).toBeEnabled();
    const cover = canvas.getByRole("region", { name: "Night Owls" });
    await expect(cover).toHaveTextContent("Club activo");
    await expect(cover).toHaveTextContent("Club EA · ID 10754");
    await expect(canvas.getByRole("heading", { name: "Otros clubes" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Invitaciones/ })).toHaveAttribute(
      "href",
      "/invitations",
    );
    const rows = () => within(canvas.getByRole("list")).getAllByRole("button");
    await expect(rows()).toHaveLength(6);
    await userEvent.click(canvas.getByText("Cuervos FC1"));
    await expect(canvas.getByRole("region", { name: "Cuervos FC1" })).toHaveFocus();
    await expect(rows()[0]).toHaveTextContent("Fera Enjaulada");
    await expect(rows()[1]).toHaveTextContent("Night Owls");
    const next = canvas.getByRole("button", { name: /Fera Enjaulada.*Usar este club/ });
    next.focus();
    await userEvent.keyboard("{Enter}");
    const current = canvas.getByRole("region", { name: "Fera Enjaulada" });
    await expect(current).toHaveTextContent("Club activo");
    await expect(within(current).getByRole("link", { name: "Mis partidos" })).toHaveAttribute(
      "href",
      "/player/matches",
    );
    await expect(rows()[0]).toHaveTextContent("Cuervos FC1");
    await userEvent.click(canvas.getByRole("button", { name: "Añadir club" }));
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(body.getByRole("dialog", { name: "Añadir club" })).toBeVisible());
    await expect(body.getByRole("textbox", { name: "Nombre del club" })).toBeVisible();
    await userEvent.click(body.getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull(), { timeout: 5_000 });
    await userEvent.click(canvas.getByRole("button", { name: "Editar identificador" }));
    const identifier = await body.findByRole("textbox", { name: "Identificador de EA" });
    await waitFor(() => expect(body.getByRole("dialog")).toBeVisible());
    await expect(identifier).toHaveValue("davos282");
    await userEvent.clear(identifier);
    await userEvent.type(identifier, "davos283");
    await userEvent.click(body.getByRole("button", { name: "Guardar cambios" }));
    await expect(await canvas.findByText("davos283")).toBeVisible();
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull(), { timeout: 5_000 });
    await expect(canvas.getByRole("region", { name: "Fera Enjaulada" })).toBeVisible();
    await expect(
      canvas.queryByRole("heading", { name: "Registra tu identificador de EA" }),
    ).toBeNull();
  },
};

export const AddAnotherClub: Story = {
  name: "Add a club without switching",
  args: { scenario: "single" },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: /Añadir otro club/ }));
    const dialog = within(await body.findByRole("dialog", { name: "Añadir club" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Nombre del club" }), "Fera{Enter}");
    await userEvent.click(await dialog.findByRole("button", { name: /Fera Barranco/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Añadir club" }));
    await waitFor(() => expect(body.getByText("Club añadido")).toBeVisible());
    await expect(await canvas.findByRole("button", { name: /Fera Barranco/ })).toHaveTextContent(
      "Recién añadido",
    );
    await expect(canvas.getByRole("region", { name: "Night Owls" })).toHaveTextContent(
      "Club activo",
    );
  },
};

export const UpdateLinkedClub: Story = {
  name: "Refresh an existing club without switching",
  args: { scenario: "ready" },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Añadir club" }));
    const dialog = within(await body.findByRole("dialog", { name: "Añadir club" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Nombre del club" }), "Fera{Enter}");
    await userEvent.click(await dialog.findByRole("button", { name: /Fera Night Owls/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Añadir club" }));
    await waitFor(() => expect(body.getByText("Club actualizado")).toBeVisible());
    const current = canvas.getByRole("region", { name: "Fera Night Owls" });
    await expect(current).toHaveTextContent("Club activo");
    await expect(current).toHaveTextContent("ID 10754");
    await expect(canvas.queryByText("Recién añadido")).toBeNull();
    await expect(within(canvas.getByRole("list")).getAllByRole("button")).toHaveLength(6);
  },
};

export const ClubsWithoutIdentifier: Story = {
  name: "Linked clubs without an EA ID",
  args: { scenario: "clubsOnly" },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await expect(await canvas.findByRole("region", { name: "Night Owls" })).toHaveTextContent(
      "Asociado el",
    );
    await userEvent.click(canvas.getByRole("button", { name: /Fera Enjaulada.*Usar este club/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Registrar identificador" }));
    const dialog = within(await body.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Identificador de EA" }), "davos282");
    await userEvent.click(dialog.getByRole("radio", { name: "PlayStation" }));
    await userEvent.click(dialog.getByRole("button", { name: "Registrar identificador" }));
    await expect(await canvas.findByText("davos282")).toBeVisible();
    await expect(canvas.getByRole("region", { name: "Fera Enjaulada" })).toHaveTextContent(
      "Club activo",
    );
    await expect(within(canvas.getByRole("list")).getAllByRole("button")).toHaveLength(5);
  },
};

export const NoClub: Story = {
  name: "Registered identifier without a club",
  args: { scenario: "noClub" },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Buscar mi club" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Editar identificador" })).toBeEnabled();
    await expect(canvas.getByRole("link", { name: /Invitaciones/ })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Actualizar datos" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Mis partidos" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Buscar mi club" }));
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(body.getByRole("dialog", { name: "Añadir club" })).toBeVisible());
    const dialog = within(body.getByRole("dialog", { name: "Añadir club" }));
    const query = dialog.getByRole("textbox", { name: "Nombre del club" });
    const confirm = () => dialog.queryByRole("button", { name: "Añadir club" });
    await userEvent.type(query, "Fera{Enter}");
    const results = within(await dialog.findByRole("list"));
    await expect(results.getAllByRole("button")).toHaveLength(3);
    await expect(confirm()).toBeNull();
    await userEvent.click(results.getByRole("button", { name: /Fera Enjaulada/ }));
    await expect(confirm()).toBeEnabled();
    await userEvent.click(results.getByRole("button", { name: /Fera Barranco/ }));
    await expect(results.getByRole("button", { pressed: true })).toHaveTextContent("33021");
    await expect(dialog.getByRole("heading")).toHaveTextContent("Fera Barranco");
    await userEvent.type(query, "s");
    await expect(confirm()).toBeNull();
    await expect(dialog.queryByRole("list")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
  },
};

export const Loading: Story = {
  name: "Loading",
  args: { scenario: "loading" },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "Actualizar datos" })).toBeNull();
    await expect(canvas.getByRole("status", { name: "Cargando datos de juego…" })).toBeVisible();
    await expect(canvasElement.querySelector("[data-slot='skeleton']")).not.toBeNull();
    await expect(
      canvas.queryByRole("heading", { name: "Registra tu identificador de EA" }),
    ).toBeNull();
    await expect(canvas.queryByRole("navigation", { name: "Pasos del registro" })).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Identificador del jugador" })).toBeNull();
    await expect(canvas.queryByText("Todavía no registraste un identificador de EA.")).toBeNull();
  },
};

export const ErrorState: Story = {
  name: "Error",
  args: { scenario: "error" },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("No se pudieron cargar tus datos de juego."),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Actualizar datos" })).toBeNull();
    await expect(
      canvas.queryByRole("heading", { name: "Registra tu identificador de EA" }),
    ).toBeNull();
    await expect(canvas.queryByRole("navigation", { name: "Pasos del registro" })).toBeNull();
    await expect(canvas.queryByText("Todavía no registraste un identificador de EA.")).toBeNull();
  },
};

export const Mobile: Story = {
  name: "Mobile",
  args: { scenario: "ready" },
  globals: { viewport: { value: "mobile1" } },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
};

export const EmptyMobile: Story = {
  name: "Empty mobile",
  args: { scenario: "empty" },
  globals: { viewport: { value: "mobile1" } },
  render: (args) => <GameDataStoryShell key={args.scenario} {...args} />,
};
