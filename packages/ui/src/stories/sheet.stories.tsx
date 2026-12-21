import type { Meta, StoryObj } from "@storybook/react-vite";
import { ListIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { applyProps, typography } from "@futrob/ui";
import { colors } from "#styles/tokens.stylex";

import { Button } from "../components/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "../components/sheet";

const styles = stylex.create({
  nav: {
    display: "grid",
    gap: "0.25rem",
    fontSize: "var(--text-sm)",
  },
  navLink: {
    borderRadius: "var(--corner-lg)",
    paddingInline: "0.75rem",
    paddingBlock: "0.625rem",
    fontWeight: 500,
    backgroundColor: {
      default: null,
      ":hover": colors.muted,
    },
  },
  full: { width: "100%" },
  sides: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.75rem",
  },
  muted: { color: colors.mutedForeground },
});

const meta = {
  title: "Components/Overlays/Sheet",
  tags: ["autodocs"],
  component: Sheet,
  parameters: { layout: "centered" },
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EnglishCloseLabel: Story = {
  render: () => (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" />}>Open navigation</SheetTrigger>
      <SheetContent closeLabel="Close">
        <SheetHeader>
          <SheetTitle>Navigation</SheetTitle>
          <SheetDescription>Close this panel to return to the encounter.</SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  ),
};

export const Playground: Story = {
  render: () => (
    <Sheet>
      <SheetTrigger render={<Button aria-label="Abrir navegación" size="icon" variant="outline" />}>
        <ListIcon />
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Navegación</SheetTitle>
          <SheetDescription>Áreas de la competición activa.</SheetDescription>
        </SheetHeader>
        <SheetBody>
          <nav {...applyProps(undefined, undefined, styles.nav)}>
            <a href="#" {...applyProps(undefined, undefined, styles.navLink)}>
              Resumen
            </a>
            <a href="#" {...applyProps(undefined, undefined, styles.navLink)}>
              Partidos
            </a>
            <a href="#" {...applyProps(undefined, undefined, styles.navLink)}>
              Estadísticas
            </a>
          </nav>
        </SheetBody>
        <SheetFooter>
          <Button {...applyProps(undefined, undefined, styles.full)}>Ir al panel</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  ),
  /**
   * Modal contract: Base UI hides the page with `aria-hidden` while open (axe reports
   * `aria-hidden-focus` as incomplete there). This proves focus cannot reach that hidden page.
   */
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByRole("button", { name: "Abrir navegación" });
    await userEvent.click(trigger);
    const dialog = await body.findByRole("dialog", { name: "Navegación" });
    await expect(dialog).toHaveAccessibleDescription("Áreas de la competición activa.");
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await expect(body.queryByRole("button", { name: "Abrir navegación" })).toBeNull();
    for (let step = 0; step < 6; step += 1) {
      await userEvent.tab();
      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    }
    await userEvent.tab({ shift: true });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(body.getByRole("button", { name: "Abrir navegación" })).toBe(trigger);
  },
};

export const Sides: Story = {
  render: () => (
    <div {...applyProps(undefined, undefined, styles.sides)}>
      {(["left", "right", "top", "bottom", "adaptive"] as const).map((side) => (
        <Sheet key={side}>
          <SheetTrigger render={<Button variant="outline" />}>{side}</SheetTrigger>
          <SheetContent side={side}>
            <SheetHeader>
              <SheetTitle>Lado {side}</SheetTitle>
              <SheetDescription>Panel anclado al borde de la pantalla.</SheetDescription>
            </SheetHeader>
            <SheetBody>
              <p {...applyProps(undefined, undefined, typography.caption, styles.muted)}>
                Contenido del sheet {side}.
              </p>
            </SheetBody>
          </SheetContent>
        </Sheet>
      ))}
    </div>
  ),
};

/** Bottom sheet below `md` (48rem), right panel from `md`; resizing never remounts it. */
export const Adaptive: Story = {
  render: () => (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" />}>Ver detalle</SheetTrigger>
      <SheetContent side="adaptive">
        <SheetHeader>
          <SheetTitle>Detalle adaptable</SheetTitle>
          <SheetDescription>Inferior en móvil y lateral desde tablet.</SheetDescription>
        </SheetHeader>
        <SheetBody>
          <p {...applyProps(undefined, undefined, typography.caption, styles.muted)}>
            El breakpoint es solo CSS: el foco y el scroll sobreviven al girar la pantalla.
          </p>
        </SheetBody>
      </SheetContent>
    </Sheet>
  ),
};
