import type { Meta, StoryObj } from "@storybook/react-vite";
import * as stylex from "@stylexjs/stylex";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { applyProps } from "@futrob/ui";

import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogClose,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
} from "../components/adaptive-dialog";
import { Button } from "../components/button";
import { Field, FieldLabel } from "../components/field";
import { Input } from "../components/input";

const styles = stylex.create({
  stack: { display: "flex", flexDirection: "column", gap: "1rem" },
  filler: { margin: 0, lineHeight: 1.6 },
});

const meta = {
  title: "Components/Overlays/AdaptiveDialog",
  tags: ["autodocs"],
  component: AdaptiveDialog,
  parameters: { layout: "centered" },
} satisfies Meta<typeof AdaptiveDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example({ defaultOpen = true, rows = 3 }: { defaultOpen?: boolean; rows?: number }) {
  return (
    <AdaptiveDialog defaultOpen={defaultOpen}>
      <AdaptiveDialogTrigger render={<Button variant="outline" />}>
        Editar perfil
      </AdaptiveDialogTrigger>
      <AdaptiveDialogContent>
        <AdaptiveDialogHeader>
          <AdaptiveDialogTitle>Mi perfil</AdaptiveDialogTitle>
          <AdaptiveDialogDescription>
            Centrado desde 48rem; hoja inferior por debajo.
          </AdaptiveDialogDescription>
        </AdaptiveDialogHeader>
        <AdaptiveDialogBody>
          <div {...applyProps(undefined, undefined, styles.stack)}>
            <Field>
              <FieldLabel htmlFor="adaptive-name">Nombre visible</FieldLabel>
              <Input defaultValue="Alex García" id="adaptive-name" />
            </Field>
            {Array.from({ length: rows }, (_, index) => (
              <p key={index} {...applyProps(undefined, undefined, styles.filler)}>
                El cuerpo es la única región desplazable: la cabecera y el pie se quedan fijos
                mientras el contenido crece.
              </p>
            ))}
          </div>
        </AdaptiveDialogBody>
        <AdaptiveDialogFooter>
          <AdaptiveDialogClose render={<Button dense variant="outline" />}>
            Cerrar
          </AdaptiveDialogClose>
        </AdaptiveDialogFooter>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function popupOf(canvasElement: HTMLElement) {
  return within(canvasElement.ownerDocument.body).findByRole("dialog", { name: "Mi perfil" });
}

async function expectOverlayContract(canvasElement: HTMLElement) {
  const popup = await popupOf(canvasElement);
  const view = canvasElement.ownerDocument.defaultView!;
  const computed = view.getComputedStyle(popup);
  // Elevated overlays carry a shadow and no perimeter border.
  await expect(computed.borderTopWidth).toBe("0px");
  await expect(computed.boxShadow).not.toBe("none");
  // The corner close button: the footer repeats the label as visible text.
  const close = popup.querySelector<HTMLElement>("button[aria-label='Cerrar']")!;
  const rect = close.getBoundingClientRect();
  await expect(rect.width).toBeGreaterThanOrEqual(44);
  await expect(rect.height).toBeGreaterThanOrEqual(44);
  return popup;
}

function handleOf(popup: HTMLElement) {
  return popup.querySelector<HTMLElement>("[data-slot='adaptive-dialog-handle']");
}

export const Desktop: Story = {
  name: "Dialog · ≥ md",
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const popup = await expectOverlayContract(canvasElement);
    await expect(handleOf(popup)).not.toBeVisible();
  },
};

const phone = (width: number) => ({
  viewport: {
    options: {
      [`phone${width}`]: {
        name: `Phone ${width}`,
        styles: { width: `${width}px`, height: "780px" },
        type: "mobile",
      },
    },
  },
});

function expectBottomSheet(popup: HTMLElement, width: number) {
  const view = popup.ownerDocument.defaultView!;
  expect(view.innerWidth).toBe(width);
  const rect = popup.getBoundingClientRect();
  expect(Math.round(rect.width)).toBe(width);
  expect(Math.round(rect.bottom)).toBe(view.innerHeight);
  expect(rect.height).toBeLessThanOrEqual(view.innerHeight * 0.85 + 1);
  expect(handleOf(popup)).toBeVisible();
}

export const Mobile390: Story = {
  name: "Sheet · 390",
  parameters: { layout: "fullscreen", ...phone(390) },
  globals: { viewport: { value: "phone390", isRotated: false } },
  render: () => <Example rows={12} />,
  play: async ({ canvasElement }) => {
    const popup = await expectOverlayContract(canvasElement);
    expectBottomSheet(popup, 390);
  },
};

export const Mobile360: Story = {
  name: "Sheet · 360",
  parameters: { layout: "fullscreen", ...phone(360) },
  globals: { viewport: { value: "phone360", isRotated: false } },
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const popup = await expectOverlayContract(canvasElement);
    expectBottomSheet(popup, 360);
  },
};

export const EscapeReturnsFocus: Story = {
  name: "Escape devuelve el foco",
  render: () => <Example defaultOpen={false} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Editar perfil" });
    await userEvent.click(trigger);
    const popup = await popupOf(canvasElement);
    await userEvent.type(within(popup).getByLabelText("Nombre visible"), " Ruiz");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};
