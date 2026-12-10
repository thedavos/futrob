import type { Meta, StoryObj } from "@storybook/react-vite";
import { Link } from "@tanstack/react-router";
import { expect, userEvent, within } from "storybook/test";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { withStubRouter } from "@/shared/presentation/stub-router.tsx";
import { AccessDeniedState } from "./access-denied-state.tsx";

type StoryArgs = { readonly locale: Locale; readonly custom: boolean };

const meta = {
  title: "Product/Shared/Access denied",
  decorators: [withStubRouter],
  parameters: {
    layout: "padded",
    a11y: { test: "error" },
    viewport: {
      options: { phone360: { name: "Phone 360", styles: { width: "360px", height: "780px" } } },
    },
  },
  args: { locale: "es", custom: false },
  argTypes: { locale: { control: "inline-radio", options: ["es", "en"] } },
  render: ({ locale, custom }) => (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <AccessDeniedState
        description={
          custom
            ? "Solo el organizador y el staff ven el plan y el uso de la organización."
            : undefined
        }
        exit={{
          label: locale === "en" ? "Back to the organization" : "Volver a la organización",
          link: <Link params={{ orgId: "org-1" }} to="/orgs/$orgId" />,
        }}
        title={custom ? "No puedes ver el plan" : undefined}
      />
    </I18nProvider>
  ),
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Generic: Story = {
  name: "Copy genérico",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No tienes acceso a esta página")).toBeVisible();
    const exit = canvas.getByRole("link", { name: "Volver a la organización" });
    await expect(exit).toHaveAttribute("href", "/orgs/org-1");
    // The exit is reachable by keyboard and shows its focus ring.
    await userEvent.tab();
    await expect(exit).toHaveFocus();
  },
};

export const PageCopy: Story = {
  name: "Copy de la página (Plan)",
  args: { custom: true },
};

export const English: Story = {
  name: "English",
  args: { locale: "en" },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("You don't have access to this page"),
    ).toBeVisible();
  },
};

export const Phone360: Story = {
  name: "360",
  globals: { viewport: { value: "phone360" } },
  play: async () => {
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
