import { goToStep } from "./journey.ts";
import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flow, installFlowApi } from "./flow.tsx";

const meta = {
  title: "Flows/Spectator",
  component: Flow,
  parameters: { layout: "fullscreen" },
  beforeEach: installFlowApi,
  argTypes: {
    profile: { control: false },
    start: { control: false },
    seed: { control: false },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  args: { profile: "Spectator", locale: "es", start: "/liga-norte" },
} satisfies Meta<typeof Flow>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {
  name: "Organización y competición",
  args: { start: "/liga-norte", seed: "official" },
};
export const Landing: Story = {
  name: "Portada, precios y registro",
  args: { start: "/", seed: "official" },
};
export const Portal: Story = {
  name: "Calendario, tabla y equipos",
  args: { start: "/liga-norte/cmp_apertura", seed: "official" },
};
export const Result: Story = {
  name: "Resultado y vuelta al portal",
  args: { start: "/liga-norte/cmp_apertura/results/partido", seed: "official" },
};
export const Pending: Story = {
  name: "Antes de oficializar",
  args: { start: "/liga-norte/cmp_apertura/calendar", seed: "ready" },
};
export const Hidden: Story = {
  name: "Competición sin publicar",
  args: { start: "/liga-norte/cmp_apertura", seed: "new" },
};

export const Follow: Story = {
  name: "Demostración · seguir un resultado",
  args: { start: "/liga-norte", seed: "official" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("link", { name: /^Liga Norte Apertura/ }));
    await userEvent.click(await canvas.findByRole("link", { name: "Calendario y resultados" }));
    await goToStep(canvasElement, "Resultado oficial");
    await expect(await canvas.findByRole("img", { name: /Resultado oficial/ })).toBeVisible();
  },
};
