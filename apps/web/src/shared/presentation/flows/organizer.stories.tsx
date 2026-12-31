import { goToStep } from "./journey.ts";
import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flow, installFlowApi } from "./flow.tsx";

const meta = {
  title: "Flows/Organizer",
  component: Flow,
  parameters: { layout: "fullscreen" },
  beforeEach: installFlowApi,
  argTypes: {
    profile: { control: false },
    start: { control: false },
    seed: { control: false },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  args: { profile: "Organizer", locale: "es", start: "/signup" },
} satisfies Meta<typeof Flow>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {
  name: "Del registro al resultado oficial",
  args: { start: "/signup", seed: "new" },
};
export const Competition: Story = {
  name: "Crear competición y publicar",
  args: { start: "/orgs/org-story/competitions/new", seed: "new" },
};
export const Fixture: Story = {
  name: "Calendario y reprogramación",
  args: { start: "/schedule", seed: "ready" },
};
export const Swiss: Story = {
  name: "Torneo suizo · retirar equipos y cerrar ronda",
  args: { start: "/orgs/org-story/competitions/season/fixture", seed: "ready" },
};
export const Analysis: Story = {
  name: "Estadísticas, rendimiento y rankings",
  args: { start: "/orgs/org-story/competitions/season/stats", seed: "official" },
};
export const Review: Story = {
  name: "Resolver disputa y oficializar",
  args: { start: "/match", seed: "dispute" },
};
export const Manual: Story = {
  name: "Captura manual y revisión",
  args: { start: "/match", seed: "manual" },
};
export const Sanctions: Story = {
  name: "Sancionar y revocar",
  args: { start: "/sanctions", seed: "official" },
};
export const Lifecycle: Story = {
  name: "Pausar, reanudar y archivar",
  args: { start: "/lifecycle", seed: "official" },
};
export const Settings: Story = {
  name: "Organización, miembros y permisos",
  args: { start: "/orgs/org-story/settings", seed: "ready" },
};
export const Staff: Story = {
  name: "Delegar acceso y revisar auditoría",
  args: { start: "/orgs/org-story/settings/members", seed: "ready" },
};
export const Plan: Story = {
  name: "Solicitar o cancelar plan",
  args: { start: "/orgs/org-story/settings/plan", seed: "ready" },
};
export const Denied: Story = {
  name: "Sin permiso de organización",
  args: { start: "/orgs/org-story", seed: "denied" },
};

export const PublishedResult: Story = {
  name: "Demostración · del registro a la clasificación",
  args: { start: "/signup", seed: "new" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      body = within(canvasElement.ownerDocument.body);
    const click = async (name: string | RegExp) =>
      userEvent.click(await canvas.findByRole("button", { name }));
    await userEvent.type(await canvas.findByLabelText("Nombre completo"), "Alex Rivera");
    await userEvent.type(canvas.getByLabelText("Correo electrónico"), "alex@example.test");
    await userEvent.type(canvas.getByLabelText("Contraseña"), "DemoFutrob2026");
    await userEvent.type(canvas.getByLabelText("Repetir contraseña"), "DemoFutrob2026");
    await click("Crear cuenta");
    await userEvent.type(
      await canvas.findByLabelText("Nombre de la organización"),
      "Liga Pacífico",
    );
    await click("Continuar");
    await click("Crear organización");
    await click("Crear competición");
    await userEvent.type(
      await canvas.findByLabelText("Nombre de la competición"),
      "Liga Pacífico 2026",
    );
    await userEvent.click(canvas.getByRole("radio", { name: /PlayStation/ }));
    const select = async (name: string, option: string) => {
      await userEvent.click(await canvas.findByRole("combobox", { name }));
      await userEvent.click(await body.findByRole("option", { name: option }));
    };
    await select("Región deportiva", "Sudamérica");
    await select("Formato inicial", "Liga");
    await click("Crear borrador");
    const nav = within(
      await canvas.findByRole("navigation", { name: "Configuración de competición" }),
    );
    await userEvent.click(nav.getByRole("button", { name: /Revisión/ }));
    await click("Publicar competición");
    await expect(await canvas.findByText("Publicada")).toBeVisible();
    await goToStep(canvasElement, "Centro de partido");
    await click("Sincronizar con EA");
    await userEvent.click(
      (await canvas.findAllByRole("button", { name: "Usar en partido 1" }))[0]!,
    );
    await click("Proponer selección");
    await userEvent.click(await body.findByRole("button", { name: "Enviar propuesta" }));
    await click("Confirmar propuesta");
    await userEvent.click(await body.findByRole("button", { name: "Confirmar" }));
    await goToStep(canvasElement, "Clasificación");
    await expect(await canvas.findByText("Liga Pacífico 2026")).toBeVisible();
    await expect((await canvas.findAllByText("Cuervos FC"))[0]).toBeVisible();
  },
};

export const Withdraw: Story = {
  name: "Demostración · retirar equipo y verificar auditoría",
  args: { start: "/orgs/org-story/competitions/season/fixture", seed: "ready" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Retirar equipo" }));
    const dialog = within(await body.findByRole("alertdialog"));
    await userEvent.click(await dialog.findByRole("combobox", { name: "Equipo" }));
    await userEvent.click(await body.findByRole("option", { name: "Sur United" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Motivo" }), "Baja voluntaria");
    await userEvent.click(dialog.getByRole("button", { name: "Confirmar retirada" }));
    await expect(await canvas.findByText("Sur United queda retirado.")).toBeVisible();
    await goToStep(canvasElement, "Auditoría");
    await expect(await canvas.findByText(/Retiro de Sur United · Baja voluntaria/)).toBeVisible();
  },
};
