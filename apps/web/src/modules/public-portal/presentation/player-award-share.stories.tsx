import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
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
  play: async ({ canvasElement }) => {
    const dialog = await openDialog(canvasElement);
    await expect(dialog.getByRole("img")).toHaveAccessibleName(
      /Demo.*Most assists.*Pase Lunar.*12 assists.*10 matches/,
    );
    await expect(dialog.getByRole("tab", { name: /Story/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(dialog.queryByRole("button", { name: "Share image" })).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Download PNG" }));
    await expect(dialog.getByText("Demo · The PNG would download.")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Copy link" }));
    await expect(dialog.getByText("Demo · The competition link would be copied.")).toBeVisible();
  },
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
  play: async ({ canvasElement }) => {
    const dialog = await openDialog(canvasElement);
    await expect(dialog.queryByRole("img")).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Reintentar" }));
    await expect(dialog.getByRole("img")).toHaveAccessibleName(
      /Máximo goleador.*Lima Nueve.*18 goles/,
    );
  },
};

async function unavailable({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement.ownerDocument.body);
  await expect(canvas.getByText("Este premio no está disponible para compartir.")).toBeVisible();
  await expect(
    canvas.queryByRole("button", { name: /Compartir|Copiar|Descargar/ }),
  ).not.toBeInTheDocument();
  await expect(canvas.queryByRole("img")).not.toBeInTheDocument();
  await expect(canvas.queryByText(/Lima Nueve|Pase Lunar|Copa Apertura/)).not.toBeInTheDocument();
}
export const NoOfficialAward: Story = { args: { scenario: "noDecision" }, play: unavailable };
export const NoConsent: Story = { args: { scenario: "noConsent" }, play: unavailable };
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
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        within(canvasElement.ownerDocument.body).queryByRole("dialog"),
      ).not.toBeInTheDocument(),
    );
    await unavailable({ canvasElement });
  },
};

export const Keyboard: Story = {
  args: { defaultOpen: false },
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole("button", { name: "Compartir premio" });
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const dialog = await openDialog(canvasElement);
    const feed = dialog.getByRole("tab", { name: /Publicación/ });
    await waitFor(() => expect(feed).toBeVisible());
    await userEvent.click(feed);
    await userEvent.keyboard("{ArrowRight}");
    await expect(dialog.getByRole("tab", { name: /Historia/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.click(dialog.getByRole("button", { name: "Compartir imagen" }));
    await expect(dialog.getByText("Demo · Se abriría el menú para compartir.")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};
