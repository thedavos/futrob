import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { buildRosterInvitationShareUrl } from "@futrob/sdk";
import { RosterInvitationPage } from "./roster-invitation-page.tsx";
import type { PlayerStoryState } from "./player-story-client.ts";
import {
  playerProfileFixture,
  playerTeamsFixture,
  playerRosterInvitationsFixture,
} from "./player-story-fixtures.ts";
import { PlayerStoryShell, PlayerStoryStub } from "./player-story-shell.tsx";

const path = "/roster-invitations/accept";
const routes = [
  { path, component: () => <RosterInvitationPage accountName="Leo Andes" /> },
  { path: "/player", component: () => <PlayerStoryStub label="Inicio del jugador" /> },
  { path: "/invitations", component: () => <PlayerStoryStub label="Invitaciones" /> },
  { path: "/invitations/accept", component: () => <PlayerStoryStub label="Aceptar invitación" /> },
];

const errors = {
  expired: "teams.roster_invitation_expired",
  full: "teams.roster_full",
  locked: "teams.roster_locked",
  conflict: "teams.roster_competition_conflict",
} as const;
type Scenario = "success" | "pending" | keyof typeof errors;
function renderPage({ scenario }: { scenario: Scenario }) {
  const state: PlayerStoryState = {
    profile: playerProfileFixture(),
    teams: playerTeamsFixture({ teams: [], activeRosterMembershipId: null }),
    rosterInvitations: playerRosterInvitationsFixture([]),
    addGameAccount: "success",
    setActiveTeam: "success",
    respondToRosterInvitation: "success",
    acceptRosterInvitation: scenario === "success" || scenario === "pending" ? scenario : "error",
    acceptRosterInvitationErrorCode:
      scenario === "success" || scenario === "pending" ? undefined : errors[scenario],
  };
  return <PlayerStoryShell key={scenario} state={state} initialPath={path} routes={routes} />;
}
const meta = {
  title: "Product/Player/Invitations/Join roster",
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  args: { scenario: "success" },
  render: renderPage,
} satisfies Meta<{ scenario: Scenario }>;
export default meta;
type Story = StoryObj<{ scenario: Scenario }>;
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(await c.findByText("Leo Andes")).toBeVisible();
    await userEvent.click(c.getByText("¿Dónde está mi invitación?"));
    await expect(c.getByText(/Busca el mensaje/)).toBeVisible();
  },
};
export const Mobile: Story = { parameters: { viewport: { defaultViewport: "mobile1" } } };
export const ConfirmLink: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.type(
      await c.findByRole("textbox"),
      buildRosterInvitationShareUrl(window.location.origin, "story-example"),
    );
    await expect(c.getByText(/Enlace de plantilla reconocido/)).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Unirme a la plantilla" }));
    await expect(await c.findByText("Inicio del jugador")).toBeVisible();
  },
};
export const WrongLink: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.type(
      await c.findByRole("textbox"),
      window.location.origin + "/invitations/accept/example",
    );
    await expect(c.getByRole("button", { name: "Unirme a la plantilla" })).toBeDisabled();
    await userEvent.click(c.getByRole("link", { name: "Ir a Aceptar invitación" }));
    await expect(await c.findByText("Aceptar invitación")).toBeVisible();
  },
};
function result(scenario: Scenario, copy: RegExp): Story {
  return {
    args: { scenario },
    play: async ({ canvasElement }) => {
      const c = within(canvasElement);
      await userEvent.type(await c.findByRole("textbox"), "example");
      await userEvent.click(c.getByRole("button", { name: "Unirme a la plantilla" }));
      await expect(await c.findByText(copy)).toBeVisible();
    },
  };
}
export const Processing = result("pending", /Procesando/);
export const Expired = result("expired", /invitación caducó/);
export const Full = result("full", /plantilla está completa/);
export const Closed = result("locked", /plantilla está cerrada/);
export const Conflict = result("conflict", /otro equipo/);
