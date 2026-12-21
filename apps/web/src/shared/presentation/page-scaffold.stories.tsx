import type { Meta, StoryObj } from "@storybook/react-vite";
import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { applyStyles, Body, Button, Card, CardContent, DropdownMenuItem } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import { withStubRouter } from "@/shared/presentation/stub-router.tsx";
import { PageScaffold, type PageScaffoldWidth } from "./page-scaffold.tsx";

const styles = stylex.create({
  // Stands in for the shell's scrolling main area and its 24 px padding.
  frame: {
    minHeight: "100dvh",
    padding: "1.5rem",
    backgroundColor: colors.background,
    color: colors.foreground,
  },
});

const VIEWPORTS = {
  phone360: { name: "Phone 360", styles: { width: "360px", height: "780px" } },
  desktop: { name: "Desktop 1600", styles: { width: "1600px", height: "900px" } },
};

type StoryArgs = {
  readonly width: PageScaffoldWidth;
  readonly breadcrumb: boolean;
  readonly actions: boolean;
  readonly overflow?: boolean;
  readonly loading: boolean;
  readonly locale: Locale;
};

function ScaffoldStory({ width, breadcrumb, actions, overflow, loading, locale }: StoryArgs) {
  return (
    <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
      <LiveStatusRegion />
      <div {...applyStyles(styles.frame)}>
        <PageScaffold
          actions={
            actions ? (
              <Button dense>{locale === "es" ? "Solicitar Pro" : "Request Pro"}</Button>
            ) : null
          }
          moreActions={
            overflow ? (
              <DropdownMenuItem
                render={<Link params={{ orgId: "org-1" }} to="/orgs/$orgId/settings" />}
              >
                {locale === "es" ? "Ajustes de la organización" : "Organization settings"}
              </DropdownMenuItem>
            ) : null
          }
          breadcrumb={
            breadcrumb
              ? [
                  {
                    label: locale === "es" ? "Ajustes de la organización" : "Organization settings",
                    link: <Link params={{ orgId: "org-1" }} to="/orgs/$orgId/settings" />,
                  },
                  { label: locale === "es" ? "Plan y uso" : "Plan and usage" },
                ]
              : undefined
          }
          loading={loading ? "Cargando el plan…" : null}
          page="organization.plan"
          width={width}
        >
          <Card aria-busy={loading || undefined}>
            <CardContent>
              <Body measure>
                El ancho del contenido sigue la variante: `narrow` para formularios, `default` para
                la mayoría de pantallas operativas y `wide` para tablas densas y calendarios.
              </Body>
            </CardContent>
          </Card>
        </PageScaffold>
      </div>
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Shared/Page scaffold",
  decorators: [withStubRouter],
  parameters: { layout: "fullscreen", a11y: { test: "error" }, viewport: { options: VIEWPORTS } },
  globals: { viewport: { value: "desktop" } },
  args: { width: "default", breadcrumb: false, actions: false, loading: false, locale: "es" },
  argTypes: {
    width: { control: "inline-radio", options: ["default", "narrow", "wide"] },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  render: (args) => <ScaffoldStory key={JSON.stringify(args)} {...args} />,
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<typeof meta>;

function mainWidth(canvasElement: HTMLElement) {
  return within(canvasElement).getByRole("main").getBoundingClientRect().width;
}

export const Default: Story = {
  name: "Ancho default (72rem)",
  play: async ({ canvasElement }) => {
    await expect(mainWidth(canvasElement)).toBeLessThanOrEqual(72 * 16);
  },
};

export const Narrow: Story = {
  name: "Ancho narrow (36rem)",
  args: { width: "narrow" },
  play: async ({ canvasElement }) => {
    await expect(mainWidth(canvasElement)).toBeLessThanOrEqual(36 * 16);
  },
};

export const Wide: Story = {
  name: "Ancho wide",
  args: { width: "wide" },
  play: async ({ canvasElement }) => {
    await expect(mainWidth(canvasElement)).toBeGreaterThan(72 * 16);
  },
};

export const BreadcrumbAndActions: Story = {
  name: "Breadcrumb y acciones",
  args: { breadcrumb: true, actions: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trail = canvas.getByRole("navigation", { name: "Migas de pan" });
    await expect(
      within(trail).getByRole("link", { name: "Ajustes de la organización" }),
    ).toHaveAttribute("href", "/orgs/org-1/settings");
    await expect(within(trail).getByText("Plan y uso")).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("heading", { level: 1, name: "Plan y uso" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Solicitar Pro" })).toBeVisible();
  },
};

/** One polite announcement through the layout's region, outside the busy content. */
export const Loading: Story = {
  name: "Cargando · un solo anuncio",
  args: { loading: true },
  play: async ({ canvasElement }) => {
    const statuses = within(canvasElement).getAllByRole("status");
    await expect(statuses).toHaveLength(1);
    await waitFor(() => expect(statuses[0]).toHaveTextContent("Cargando el plan…"));
    await expect(statuses[0]!.closest("[aria-busy='true']")).toBeNull();
  },
};

export const Phone360: Story = {
  name: "Breadcrumb y acciones · 360",
  args: { breadcrumb: true, actions: true, width: "narrow" },
  globals: { viewport: { value: "phone360" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Ir a…" });
    await userEvent.click(trigger);
    const popup = await within(canvasElement.ownerDocument.body).findByRole("dialog", {
      name: "Migas de pan",
    });
    await expect(
      within(popup).getByRole("link", { name: "Ajustes de la organización" }),
    ).toHaveAttribute("href", "/orgs/org-1/settings");
    await expect(within(popup).getByText("Plan y uso")).toHaveAttribute("aria-current", "page");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const English: Story = {
  name: "English",
  args: { locale: "en", breadcrumb: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("heading", { level: 1, name: "Plan and usage" }),
    ).toBeVisible();
  },
};

export const MoreActions: Story = {
  name: "Acciones adicionales",
  args: { actions: true, overflow: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Más" });
    await userEvent.click(button);
    const menu = await within(canvasElement.ownerDocument.body).findByRole("menu");
    await expect(
      within(menu).getByRole("menuitem", { name: "Ajustes de la organización" }),
    ).toHaveAttribute("href", "/orgs/org-1/settings");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(button).toHaveFocus());
  },
};
