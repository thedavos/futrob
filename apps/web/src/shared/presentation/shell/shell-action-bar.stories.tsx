import type { Meta, StoryObj } from "@storybook/react-vite";
import * as stylex from "@stylexjs/stylex";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { applyStyles, Body, PageHeader, PageHeaderTitle } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { CompetitionSetupActionBarRegistration } from "@/modules/competitions/presentation/competition-setup-action-bar.tsx";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { ShellBarAction } from "./shell-bar-actions.ts";
import { ShellActionBarHost, ShellActionBarProvider } from "./shell-action-bar.tsx";

const styles = stylex.create({
  frame: {
    display: "flex",
    height: "100dvh",
    flexDirection: "column",
    backgroundColor: colors.background,
    color: colors.foreground,
  },
  main: {
    minHeight: 0,
    flexGrow: 1,
    overflowY: "auto",
    padding: "1.5rem",
  },
});

const VIEWPORTS = {
  phone360: { name: "Phone 360", styles: { width: "360px", height: "780px" } },
  phone390: { name: "Phone 390", styles: { width: "390px", height: "844px" } },
  desktop: { name: "Desktop 1280", styles: { width: "1280px", height: "800px" } },
};

type StoryArgs = {
  readonly shellCommands: number;
  readonly pageActions: boolean;
  readonly onAcceptInvite: () => void;
  readonly onAddClub: () => void;
  readonly onSave: () => void;
};

function shellActions(args: StoryArgs): readonly ShellBarAction[] {
  const all: readonly ShellBarAction[] = [
    { id: "accept-invite", label: "Aceptar invitación", onSelect: args.onAcceptInvite },
    { id: "associate-club", label: "Añadir club", variant: "outline", onSelect: args.onAddClub },
  ];
  return all.slice(0, args.shellCommands);
}

function ShellActionBarStory(args: StoryArgs) {
  return (
    <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
      <ShellActionBarProvider>
        <div {...applyStyles(styles.frame)}>
          <main {...applyStyles(styles.main)}>
            <PageHeader>
              <PageHeaderTitle>
                {args.pageActions ? "Configuración" : "Mis competiciones"}
              </PageHeaderTitle>
            </PageHeader>
            <Body measure>
              El contenido se desplaza por encima de la barra; la barra inferior queda fija con su
              área segura.
            </Body>
            {args.pageActions ? (
              <CompetitionSetupActionBarRegistration
                busy={false}
                canContinue
                canGoBack
                canSave
                onBack={fn()}
                onContinue={fn()}
                onSave={args.onSave}
                saving={null}
                step={2}
                total={5}
              />
            ) : null}
          </main>
          <ShellActionBarHost shellActions={shellActions(args)} />
        </div>
      </ShellActionBarProvider>
    </I18nProvider>
  );
}

const meta = {
  title: "Product/Shell/Action bar",
  parameters: {
    layout: "fullscreen",
    a11y: { test: "error" },
    viewport: { options: VIEWPORTS },
    docs: {
      description: {
        component:
          "Única barra inferior del shell. Debajo de `md` recoge los comandos contextuales que " +
          "el command bar muestra en escritorio; las acciones propias de la página (Setup) tienen " +
          "prioridad y `⋯` aparece solo cuando hay acciones secundarias reales.",
      },
    },
  },
  globals: { viewport: { value: "phone360" } },
  args: {
    shellCommands: 1,
    pageActions: false,
    onAcceptInvite: fn(),
    onAddClub: fn(),
    onSave: fn(),
  },
  argTypes: {
    shellCommands: { control: { type: "range", min: 0, max: 2 } },
  },
  render: (args) => <ShellActionBarStory {...args} />,
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The bar on a phone: a shell command alone stays visible, with no `⋯`. */
export const ShellCommandPhone360: Story = {
  name: "Comando del shell · 360",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const accept = await canvas.findByRole("button", { name: "Aceptar invitación" });
    await expect(accept).toBeVisible();
    const box = accept.getBoundingClientRect();
    await expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(canvas.queryByRole("button", { name: "Más acciones" })).toBeNull();

    // The bar keeps its bottom padding (plus env(safe-area-inset-bottom) on notched phones).
    const bar = canvasElement.querySelector<HTMLElement>("[data-slot='action-bar']")!;
    await expect(parseFloat(getComputedStyle(bar).paddingBottom)).toBeGreaterThanOrEqual(12);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    await userEvent.click(accept);
    await expect(args.onAcceptInvite).toHaveBeenCalledOnce();
  },
};

/** Two shell commands: the first stays visible, the second waits behind `⋯`. */
export const ShellCommandsPhone390: Story = {
  name: "Comandos del shell con ⋯ · 390",
  args: { shellCommands: 2 },
  globals: { viewport: { value: "phone390" } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await expect(await canvas.findByRole("button", { name: "Aceptar invitación" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Añadir club" })).toBeNull();

    const more = canvas.getByRole("button", { name: "Más acciones" });
    const box = more.getBoundingClientRect();
    await expect(box.width).toBeGreaterThanOrEqual(44);
    await expect(box.height).toBeGreaterThanOrEqual(44);

    // Keyboard: open with Enter, close with Escape, focus goes back to ⋯.
    more.focus();
    await userEvent.keyboard("{Enter}");
    const sheet = await page.findByRole("dialog", { name: "Más acciones" });
    await waitFor(() =>
      expect(within(sheet).getByRole("button", { name: "Añadir club" })).toBeVisible(),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(more).toHaveFocus());

    // Choosing an action closes the sheet, runs the shared handler and returns focus.
    await userEvent.click(more);
    const reopened = await page.findByRole("dialog", { name: "Más acciones" });
    await userEvent.click(within(reopened).getByRole("button", { name: "Añadir club" }));
    await expect(args.onAddClub).toHaveBeenCalledOnce();
    await waitFor(() => expect(page.queryByRole("dialog", { name: "Más acciones" })).toBeNull());
    await waitFor(() => expect(more).toHaveFocus());
  },
};

/** Setup registers its own actions: they take the bar and the shell command moves into `⋯`. */
export const CoexistsWithSetupPhone360: Story = {
  name: "Coexistencia con Setup · 360",
  args: { pageActions: true },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const save = await canvas.findByRole("button", { name: "Guardar borrador" });
    await expect(save).toBeVisible();
    await expect(save.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(canvas.getByRole("button", { name: "Continuar" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Aceptar invitación" })).toBeNull();
    await expect(canvasElement.querySelectorAll("[data-slot='action-bar']")).toHaveLength(1);

    await userEvent.click(canvas.getByRole("button", { name: "Más acciones" }));
    const sheet = await page.findByRole("dialog", { name: "Más acciones" });
    await userEvent.click(within(sheet).getByRole("button", { name: "Aceptar invitación" }));
    await expect(args.onAcceptInvite).toHaveBeenCalledOnce();

    await userEvent.click(save);
    await expect(args.onSave).toHaveBeenCalledOnce();
  },
};

/** Page actions alone on a phone: no shell command, so no `⋯`. */
export const SetupOnlyPhone360: Story = {
  name: "Solo Setup · 360",
  args: { pageActions: true, shellCommands: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Guardar borrador" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Más acciones" })).toBeNull();
  },
};

/** From `md` the shell commands stay in the top command bar; the bottom bar is page-only. */
export const DesktopPageActions: Story = {
  name: "Escritorio · solo acciones de página",
  args: { pageActions: true, shellCommands: 2 },
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Guardar borrador" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Más acciones" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Aceptar invitación" })).toBeNull();
  },
};

/** Desktop without page actions: no bottom bar at all. */
export const DesktopShellCommandsOnly: Story = {
  name: "Escritorio · sin barra",
  args: { shellCommands: 2 },
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const bar = canvasElement.querySelector<HTMLElement>("[data-slot='action-bar']")!;
    await expect(bar).not.toBeVisible();
  },
};
