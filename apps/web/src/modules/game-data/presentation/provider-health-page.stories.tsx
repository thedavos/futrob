import { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, userEvent, within } from "storybook/test";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { withStubRouter } from "@/shared/presentation/stub-router.tsx";
import { ProviderHealthPage } from "./provider-health-page.tsx";
import { setProviderHealthStoryScenario } from "./provider-health-story-client.ts";

const SCENARIO_IDS = ["ready", "empty", "loading", "error", "denied"] as const;

type ScenarioId = (typeof SCENARIO_IDS)[number];

type StoryArgs = {
  readonly scenario: ScenarioId;
};

const styles = stylex.create({
  frame: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    paddingInline: "1.5rem",
    paddingBlock: "1.5rem",
  },
});

const phone360Viewport = {
  globals: { viewport: { value: "phone360", isRotated: false } },
  parameters: {
    viewport: {
      options: {
        phone360: { name: "Phone 360", styles: { width: "360px", height: "800px" } },
      },
    },
  },
};

function ProviderHealthStory({ scenario }: StoryArgs) {
  const client = useMemo(() => {
    setProviderHealthStoryScenario(scenario);
    return new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
  }, [scenario]);

  return (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <div {...applyProps(undefined, undefined, styles.frame)}>
          <ProviderHealthPage />
        </div>
      </I18nProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Product/Admin/Provider health",
  decorators: [withStubRouter],
  parameters: { layout: "fullscreen" },
  args: { scenario: "ready" },
  argTypes: {
    scenario: { control: "select", options: [...SCENARIO_IDS] },
  },
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<StoryArgs>;

export const Playground: Story = {
  render: (args) => <ProviderHealthStory key={args.scenario} {...args} />,
};

export const Ready: Story = {
  args: { scenario: "ready" },
  render: (args) => <ProviderHealthStory key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Salud del proveedor EA" }),
    ).toBeVisible();
    await expect(await canvas.findByText("Degradado")).toBeVisible();
    await userEvent.click(canvas.getByText("Circuito semiabierto", { selector: "summary span" }));
    await expect(canvas.getByText(/Si las pruebas tienen éxito/)).toBeVisible();
    await expect(canvas.getByText(/80/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Actualizar" })).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent("");
    await expect(canvasElement.querySelector("[aria-busy='true']")).toBeNull();
  },
};

export const Empty: Story = {
  args: { scenario: "empty" },
  render: (args) => <ProviderHealthStory key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Aún no hay actividad del proveedor")).toBeVisible();
  },
};

export const Loading: Story = {
  args: { scenario: "loading" },
  render: (args) => <ProviderHealthStory key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = await canvas.findByRole("main");
    await expect(page).not.toHaveAttribute("aria-busy");
    const status = canvas.getByRole("status");
    await expect(status).toHaveTextContent("Cargando la salud del proveedor…");
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    const busyBody = page.querySelector("[aria-busy='true']");
    await expect(busyBody).not.toBeNull();
    await expect(canvas.getByRole("button", { name: "Actualizar" })).toBeVisible();
    await expect(canvas.queryByText("Degradado")).toBeNull();
    await expect(canvas.queryByText("Circuito semiabierto")).toBeNull();
  },
};

export const LoadingNarrow: Story = {
  name: "Cargando · 360",
  args: { scenario: "loading" },
  ...phone360Viewport,
  render: (args) => <ProviderHealthStory key={`${args.scenario}-narrow`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(window.innerWidth).toBe(360);
    const page = await canvas.findByRole("main");
    await expect(page).not.toHaveAttribute("aria-busy");
    const status = canvas.getByRole("status");
    await expect(status).toHaveTextContent("Cargando la salud del proveedor…");
    await expect(status.closest("[aria-busy='true']")).toBeNull();
    const busyBody = page.querySelector("[aria-busy='true']");
    await expect(busyBody).not.toBeNull();

    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const ErrorState: Story = {
  name: "Error",
  args: { scenario: "error" },
  render: (args) => <ProviderHealthStory key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("No pudimos cargar la salud del proveedor."),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Reintentar" })).toBeVisible();
  },
};

export const Denied: Story = {
  args: { scenario: "denied" },
  render: (args) => <ProviderHealthStory key={args.scenario} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Salud del proveedor EA" }),
    ).toBeVisible();
    await expect(await canvas.findByText("No tienes acceso a este panel")).toBeVisible();
  },
};

export const Narrow: Story = {
  args: { scenario: "ready" },
  ...phone360Viewport,
  render: (args) => <ProviderHealthStory key={`${args.scenario}-narrow`} {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(window.innerWidth).toBe(360);
    await expect(
      await canvas.findByRole("heading", { name: "Salud del proveedor EA" }),
    ).toBeVisible();
    await expect(await canvas.findByText("Degradado")).toBeVisible();
    await userEvent.click(canvas.getByText("Caché"));
    await expect(canvas.getByText("Datos antiguos servidos")).toBeVisible();
    await userEvent.click(canvas.getByText("Cómo se calcula la muestra"));
    await expect(canvas.getByText(/1000 llamadas/)).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
