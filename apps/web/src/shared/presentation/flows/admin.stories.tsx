import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flow, installFlowApi } from "./flow.tsx";

const meta = {
  title: "Flows/Admin",
  component: Flow,
  parameters: { layout: "fullscreen" },
  beforeEach: installFlowApi,
  argTypes: {
    profile: { control: false },
    start: { control: false },
    seed: { control: false },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  args: { profile: "Admin", locale: "es", start: "/admin" },
} satisfies Meta<typeof Flow>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {
  name: "Administración de plataforma",
  args: { start: "/admin", seed: "ready" },
};
export const Billing: Story = {
  name: "Asignar planes y Player Plus",
  args: { start: "/admin/billing", seed: "ready" },
};
export const Disputes: Story = {
  name: "Registrar y resolver disputas",
  args: { start: "/admin/billing/disputes", seed: "ready" },
};
export const Provider: Story = {
  name: "Consultar estado de EA",
  args: { start: "/admin/provider-health", seed: "ready" },
};
export const Denied: Story = {
  name: "Acceso denegado",
  args: { start: "/admin/billing", seed: "denied" },
};

export const Assign: Story = {
  name: "Demostración · aprobar solicitud",
  args: { start: "/admin/billing", seed: "ready" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Asignar .* a Liga Norte/ }));
    await userEvent.type(await canvas.findByLabelText("Motivo"), "Acuerdo de prueba");
    await userEvent.click(canvas.getByRole("button", { name: "Revisar cambio" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Confirmar asignación" }));
    await expect(await canvas.findByText("No hay solicitudes pendientes.")).toBeVisible();
  },
};
