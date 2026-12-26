import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { AwardDemo, scenarios, type AwardDemoProps } from "./player-award-share-demo.tsx";

function Preview({ locale, ...props }: AwardDemoProps & { readonly locale: Locale }) {
  return (
    <I18nProvider key={locale} initialLocale={locale}>
      <AwardDemo key={[props.scenario, props.defaultOpen, props.format].join("/")} {...props} />
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Public portal/Player award preview",
  component: Preview,
  parameters: { layout: "centered", a11y: { test: "error" } },
  args: { locale: "es", scenario: "scorer", defaultOpen: true, format: "feed", fileSharing: true },
  argTypes: {
    locale: { control: "radio", options: ["es", "en"] },
    scenario: { control: "select", options: scenarios },
    format: { control: "radio", options: ["feed", "story"] },
  },
} satisfies Meta<typeof Preview>;
export default meta;
type Story = StoryObj<typeof meta>;

async function openDialog(canvasElement: HTMLElement) {
  return within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
}

export const Playground: Story = {};
export const AssistsStory: Story = {
  args: { locale: "en", scenario: "assists", format: "story", fileSharing: false },
};
export const LongNames: Story = { args: { scenario: "longNames" } };
export const Loading: Story = {
  args: { scenario: "loading" },
  play: async ({ canvasElement }) => {
    const dialog = await openDialog(canvasElement);
    await expect(dialog.getByRole("status")).toHaveTextContent("Preparando la vista previa");
    await expect(dialog.queryByRole("img")).not.toBeInTheDocument();
    await expect(
      dialog.queryByRole("button", { name: /Compartir|Descargar|Copiar/ }),
    ).not.toBeInTheDocument();
  },
};
export const Retry: Story = {
  args: { scenario: "error" },
};

export const PermissionWithdrawn: Story = {
  args: { scenario: "withdrawOnAction" },
  play: async ({ canvasElement }) => {
    const dialog = await openDialog(canvasElement);
    await userEvent.click(dialog.getByRole("button", { name: "Compartir imagen" }));
    await expect(dialog.getByRole("alert")).toHaveTextContent(
      "Este premio no está disponible para compartir.",
    );
    await expect(dialog.queryByRole("img")).not.toBeInTheDocument();
    await expect(
      dialog.queryByRole("button", { name: /Compartir|Descargar|Copiar/ }),
    ).not.toBeInTheDocument();
  },
};

export const Keyboard: Story = {
  args: { defaultOpen: false },
};
