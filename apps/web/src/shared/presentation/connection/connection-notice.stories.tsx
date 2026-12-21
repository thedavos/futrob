import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { I18nProvider } from "../i18n/i18n-provider.tsx";
import { ConnectionNotice } from "./connection-notice.tsx";

const meta = {
  title: "Product/Shell/Connection",
  component: ConnectionNotice,
  decorators: [
    (Story, context) => (
      <I18nProvider
        initialLocale={context.parameters.locale ?? "es"}
        persistLocale={async () => undefined}
      >
        <Story />
      </I18nProvider>
    ),
  ],
  parameters: {
    layout: "padded",
    a11y: { test: "error" },
    viewport: {
      options: { phone: { name: "Phone 320", styles: { width: "320px", height: "720px" } } },
    },
  },
  args: { phase: "offline", updatedAt: Date.UTC(2026, 11, 20, 19, 42), retry: fn() },
  argTypes: {
    phase: {
      control: "select",
      options: ["offline", "checking", "restored", "unavailable", "failed"],
    },
  },
} satisfies Meta<typeof ConnectionNotice>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {};
export const OfflineMobile: Story = {
  name: "Sin conexión · 320 px",
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement, args }) => {
    const retry = within(canvasElement).getByRole("button", { name: "Reintentar" });
    const rect = retry.getBoundingClientRect();
    await expect(rect.width).toBeGreaterThanOrEqual(44);
    await expect(rect.height).toBeGreaterThanOrEqual(44);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
    await userEvent.click(retry);
    await expect(args.retry).toHaveBeenCalledOnce();
  },
};
export const FirstVisit: Story = { name: "Sin datos previos", args: { updatedAt: undefined } };
export const Checking: Story = {
  name: "Reconectando",
  args: { phase: "checking", retry: undefined },
};
export const Restored: Story = {
  name: "Conexión restablecida",
  args: { phase: "restored", retry: undefined },
};
export const Unavailable: Story = {
  name: "Servicio no disponible",
  args: { phase: "unavailable", updatedAt: undefined },
};
export const Failed: Story = {
  name: "Lectura fallida · EN",
  parameters: { locale: "en" },
  args: { phase: "failed", message: "We couldn't refresh the standings." },
};
