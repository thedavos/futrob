import { goToStep } from "./journey.ts";
import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flow, installFlowApi } from "./flow.tsx";

const meta = {
  title: "Flows/Player",
  component: Flow,
  parameters: { layout: "fullscreen" },
  beforeEach: installFlowApi,
  argTypes: {
    profile: { control: false },
    start: { control: false },
    seed: { control: false },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  args: { profile: "Player", locale: "es", start: "/signup" },
} satisfies Meta<typeof Flow>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {
  name: "Registro y espacio personal",
  args: { start: "/signup", seed: "ready" },
};
export const Onboarding: Story = {
  name: "Elegir perfil y vincular club",
  args: { start: "/onboarding/intention", seed: "ready" },
};
export const Explore: Story = {
  name: "Explorar e inscribir equipo",
  args: { start: "/player/competitions/explore", seed: "ready" },
};
export const Invitations: Story = {
  name: "Responder invitaciones",
  args: { start: "/invitations", seed: "ready" },
};
export const Join: Story = {
  name: "Unirme con código",
  args: { start: "/roster-invitations/accept", seed: "ready" },
};
export const Accounts: Story = {
  name: "Gestionar cuentas y clubes",
  args: { start: "/player/game-accounts", seed: "ready" },
};
export const Matches: Story = {
  name: "Partidos, filtros y detalle",
  args: { start: "/player/matches", seed: "ready" },
};
export const Statistics: Story = {
  name: "Estadísticas, Player Plus y partidos",
  args: { start: "/player/statistics", seed: "ready" },
};
export const Competition: Story = {
  name: "Mi equipo y estadísticas oficiales",
  args: { start: "/player/competitions", seed: "official" },
};
export const Activity: Story = {
  name: "Actividad y pendientes",
  args: { start: "/player/activity", seed: "ready" },
};
export const Settings: Story = {
  name: "Perfil, seguridad y sesiones",
  args: { start: "/player/profile", seed: "ready" },
};
export const Recovery: Story = {
  name: "Recuperar contraseña e iniciar sesión",
  args: { start: "/forgot-password", seed: "ready" },
};
export const Email: Story = {
  name: "Cancelar avisos por correo",
  args: { start: "/email/unsubscribe", seed: "ready" },
};
export const Delete: Story = {
  name: "Solicitar y cancelar eliminación",
  args: { start: "/account/delete", seed: "ready" },
};

export const FilterAndReturn: Story = {
  name: "Demostración · volver al filtro de liga",
  args: { start: "/player/matches", seed: "ready" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText("3 partidos");
    await userEvent.click(await canvas.findByRole("radio", { name: "Liga" }));
    await canvas.findByText("1 partido");
    await userEvent.click(await canvas.findByRole("link", { name: /^Ver Fera Enjaulada/ }));
    await userEvent.click(await canvas.findByRole("link", { name: "Mis partidos" }));
    await expect(await canvas.findByText("1 partido")).toBeVisible();
    await expect(canvas.getByRole("radio", { name: "Liga" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  },
};

export const ApprovedEntry: Story = {
  name: "Demostración · inscribir equipo y revisar solicitud",
  args: { start: "/player/competitions/explore", seed: "ready" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("link", { name: "Ver competición" }));
    await userEvent.type(await canvas.findByLabelText("Nombre del equipo"), "Cruz del Sur");
    await userEvent.click(canvas.getByRole("button", { name: "Enviar solicitud" }));
    await expect(await canvas.findByText("Solicitud enviada")).toBeVisible();
    await goToStep(canvasElement, "Revisar como organizador");
    await userEvent.click(await canvas.findByRole("button", { name: "Aprobar" }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("alertdialog"));
    await userEvent.click(await dialog.findByRole("button", { name: "Aprobar inscripción" }));
    await expect(await canvas.findByText("Aprobada")).toBeVisible();
    await userEvent.click(await canvas.findByRole("button", { name: "Volver" }));
    await userEvent.click(
      await canvas.findByRole("link", { name: "Ver partidos de la competición" }),
    );
    await goToStep(canvasElement, "Mi equipo");
    await expect(await canvas.findByText("Cruz del Sur")).toBeVisible();
  },
};

export const PlayerClub: Story = {
  name: "Demostración · vincular cuenta y entrar con mi club",
  args: { start: "/onboarding/intention", seed: "ready" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Empezar como jugador/ }));
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "Identificador de EA" }),
      "gamer23",
    );
    await userEvent.click(canvas.getByRole("radio", { name: "Nintendo Switch 2" }));
    await userEvent.click(canvas.getByRole("button", { name: "Guardar y continuar" }));
    await userEvent.type(await canvas.findByRole("textbox", { name: "Nombre del club" }), "Fera");
    await userEvent.click(canvas.getByRole("button", { name: "Buscar club" }));
    await userEvent.click(await canvas.findByRole("button", { name: /Fera Enjaulada/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Revisar club" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Entrar a mi espacio" }));
    await goToStep(canvasElement, "Datos de juego");
    await expect(await canvas.findByText(/gamer23/)).toBeVisible();
  },
};
