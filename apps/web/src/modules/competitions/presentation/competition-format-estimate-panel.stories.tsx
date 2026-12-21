import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { FormatPlayEstimate } from "./competition-format-estimate-panel.tsx";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";

const meta = {
  decorators: [
    (Story) => (
      <I18nProvider initialLocale="es">
        <Story />
      </I18nProvider>
    ),
  ],
  title: "Product/Organizer/Competition setup/Format estimate",
  component: FormatPlayEstimate,
  parameters: { layout: "padded" },
  args: {
    expectedTeams: "8",
    format: "league",

    legs: "double",
    regularMatches: 2,
    knockoutMatches: 2,
  },
} satisfies Meta<typeof FormatPlayEstimate>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const League: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Así se jugará" })).toBeVisible();
    await expect(canvas.getByText("Estimación con 8 equipos.")).toBeVisible();
    await expect(canvas.getByText("112")).toBeVisible();
    await expect(canvas.getByText("Partidos")).toBeVisible();
    await expect(canvas.getByText("Jornadas")).toBeVisible();
    await expect(canvas.getByText("Cruces")).toBeVisible();
    await expect(canvas.getByText("14")).toBeVisible();
    await expect(canvas.getByText("56")).toBeVisible();
    await expect(
      canvas.getByText("Esta estimación cambia cuando confirmes los participantes."),
    ).toBeVisible();
  },
};

export const Knockout: Story = {
  args: {
    format: "knockout",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("14")).toBeVisible();
    await expect(canvas.getByText("3")).toBeVisible();
    await expect(canvas.getByText("7")).toBeVisible();
  },
};

export const MissingTeams: Story = {
  args: { expectedTeams: "1" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Indica los equipos previstos para estimar.")).toBeVisible();
    await expect(canvas.getAllByText("—").length).toBeGreaterThanOrEqual(3);
  },
};
