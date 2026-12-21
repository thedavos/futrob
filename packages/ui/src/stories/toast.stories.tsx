import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { applyStyles } from "#styles/apply";
import { Button } from "../components/button";
import { ToastProvider, useToast, type ToastOptions } from "../components/toast";

const styles = stylex.create({
  row: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.5rem",
  },
});

const EXAMPLES = {
  default: { title: "Sincronización en cola", description: "Te avisamos cuando termine." },
  success: { title: "Enlace copiado", variant: "success" },
  warning: {
    title: "Guardado sin escudo",
    description: "El perfil se guardó, pero el escudo no se pudo subir.",
    variant: "warning",
  },
  destructive: {
    title: "No pudimos copiar el enlace",
    description: "Cópialo a mano desde la barra de direcciones.",
    variant: "destructive",
  },
} as const satisfies Record<string, ToastOptions>;

function Launcher({ items }: { readonly items: readonly (ToastOptions & { label: string })[] }) {
  const toast = useToast();
  return (
    <div {...applyStyles(styles.row)}>
      {items.map(({ label, ...options }) => (
        <Button key={label} onClick={() => toast.show(options)} variant="outline">
          {label}
        </Button>
      ))}
    </div>
  );
}

function Frame({ children }: { readonly children: ReactNode }) {
  return (
    <ToastProvider closeLabel="Cerrar aviso" label="Notificaciones">
      {children}
    </ToastProvider>
  );
}

const meta = {
  title: "Components/Feedback/Toast",
  tags: ["autodocs"],
  component: ToastProvider,
  parameters: {
    layout: "centered",
    // Each story mounts its own provider; skip the global one so there is one region.
    toast: false,
    docs: {
      description: {
        component:
          "Feedback breve y transitorio sobre Base UI Toast: enlace copiado, cambios guardados. " +
          "El viewport es una región `aria-live` educada, así que cada aviso se anuncia una vez; " +
          "no repetirlo en `LiveStatusRegion`. Los errores de campo siguen junto al control. " +
          "Insignia por estado, ancho adaptable y cuenta atrás solo para acciones temporales. " +
          "`elevation.md` sin borde, `z.toast`, cierre de 44 px y entrada por `opacity` + " +
          "`translate` con duraciones de token (0 ms con `prefers-reduced-motion`).",
      },
    },
  },
  args: { label: "Notificaciones", closeLabel: "Cerrar aviso" },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof ToastProvider>;

export default meta;
type Story = StoryObj<typeof meta>;

function toasts() {
  return [...document.body.querySelectorAll<HTMLElement>("[data-slot='toast']")];
}

export const Variants: Story = {
  name: "Variantes",
  render: () => (
    <Frame>
      <Launcher
        items={[
          { label: "Default", ...EXAMPLES.default },
          { label: "Success", ...EXAMPLES.success },
          { label: "Warning", ...EXAMPLES.warning },
          { label: "Destructive", ...EXAMPLES.destructive },
        ]}
      />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Success" }));
    const region = within(document.body).getByRole("region", { name: "Notificaciones" });
    await waitFor(() => expect(within(region).getByText("Enlace copiado")).toBeVisible());
    await expect(toasts()[0]).toHaveAttribute("data-variant", "success");
  },
};

export const Queue: Story = {
  name: "Cola múltiple",
  render: () => (
    <Frame>
      <Launcher
        items={[
          { label: "Copiar enlace", ...EXAMPLES.success, title: "Enlace copiado" },
          { label: "Guardar", title: "Cambios guardados", variant: "success" },
          { label: "Sincronizar", ...EXAMPLES.default },
          { label: "Aviso", ...EXAMPLES.warning },
        ]}
      />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ["Copiar enlace", "Guardar", "Sincronizar", "Aviso"]) {
      await userEvent.click(canvas.getByRole("button", { name }));
    }
    // Three visible at most; the oldest is limited, not removed.
    await waitFor(() =>
      expect(toasts().filter((t) => !t.hasAttribute("data-limited"))).toHaveLength(3),
    );
  },
};

export const WithAction: Story = {
  name: "Con acción",
  render: () => (
    <Frame>
      <Launcher
        items={[
          {
            label: "Revocar invitación",
            title: "Invitación revocada",
            id: "invitation",
            description: "El enlace ya no funciona.",
            variant: "default",
            action: { label: "Deshacer", onClick: () => undefined },
          },
        ]}
      />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Revocar invitación" }),
    );
    const region = within(document.body).getByRole("region", { name: "Notificaciones" });
    const action = await within(region).findByRole("button", { name: "Deshacer" });
    // Base UI hides the close button from assistive tech until the stack expands (hover, focus).
    await userEvent.hover(toasts()[0]!);
    const close = await within(region).findByRole("button", { name: "Cerrar aviso" });
    // Layout height: the toast's enter transform scales its box by a fraction of a pixel.
    await expect(close.offsetHeight).toBeGreaterThanOrEqual(44);
    await waitFor(() => expect(action).toBeVisible());
  },
};

export const Announcements: Story = {
  name: "Anuncios",
  parameters: {
    docs: {
      description: {
        story:
          "Solo el viewport anuncia: `role=region` + `aria-live=polite`. Destructive usa prioridad " +
          "alta (`role=alert`). La página no duplica el texto en otra región viva.",
      },
    },
  },
  render: () => (
    <Frame>
      <Launcher
        items={[
          { label: "Copiar", ...EXAMPLES.success },
          { label: "Fallo", ...EXAMPLES.destructive },
        ]}
      />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Copiar" }));
    const region = within(document.body).getByRole("region", { name: "Notificaciones" });
    await expect(region.closest("[aria-live='polite']")).not.toBeNull();
    await waitFor(() =>
      expect(within(document.body).getAllByText("Enlace copiado")).toHaveLength(1),
    );
  },
};

export const ReducedMotion: Story = {
  name: "Movimiento reducido",
  parameters: {
    docs: {
      description: {
        story:
          "Entrada y salida usan `--duration-normal`, que vale 0 ms con " +
          "`prefers-reduced-motion: reduce`: el aviso aparece y desaparece sin desplazamiento. " +
          "Actívalo en el sistema o en DevTools (Rendering → Emulate CSS media) para revisarlo.",
      },
    },
  },
  render: () => (
    <Frame>
      <Launcher items={[{ label: "Guardar", title: "Cambios guardados", variant: "success" }]} />
    </Frame>
  ),
};

const phone = {
  viewport: {
    options: {
      phone360: {
        name: "Phone 360",
        styles: { width: "360px", height: "780px" },
        type: "mobile",
      },
    },
  },
};

export const Mobile: Story = {
  name: "Móvil · 360",
  parameters: { layout: "fullscreen", ...phone },
  globals: { viewport: { value: "phone360", isRotated: false } },
  render: () => (
    <Frame>
      <Launcher items={[{ label: "Copiar enlace", ...EXAMPLES.warning }]} />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Copiar enlace" }));
    await waitFor(() => expect(toasts()).toHaveLength(1));
    const rect = toasts()[0]!.getBoundingClientRect();
    // A short message can leave more room than the minimum gutter.
    await expect(Math.round(rect.left)).toBeGreaterThanOrEqual(16);
    await expect(Math.round(window.innerWidth - rect.right)).toBeGreaterThanOrEqual(16);
  },
};
