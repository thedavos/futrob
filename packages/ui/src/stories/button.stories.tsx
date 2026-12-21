import { expect, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  ArrowClockwiseIcon,
  DownloadSimpleIcon,
  FloppyDiskIcon,
  TrashIcon,
  ArrowUpRightIcon,
  PlusIcon,
  MagnifyingGlassIcon,
  GearIcon,
} from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  applyProps,
  typography,
  TextLink,
  DropdownMenu,
  DropdownMenuActionsTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@futrob/ui";
import { colors } from "#styles/tokens.stylex";

import { Button } from "../components/button";
import { ButtonIcon } from "../components/button-icon";

const styles = stylex.create({
  panel: {
    display: "flex",
    maxWidth: "42rem",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
    borderRadius: "var(--corner-xl)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: "1rem",
  },
  stack: {
    display: "grid",
    gap: "1.25rem",
    borderRadius: "var(--corner-xl)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: "1.5rem",
  },
  group: {
    display: "grid",
    gap: "0.5rem",
  },
  muted: { color: colors.mutedForeground },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
  },
  marketing: {
    borderRadius: "var(--corner-xl)",
    backgroundColor: colors.neutral950,
    padding: "2rem",
  },
});

const meta = {
  title: "Components/Actions/Button",
  tags: ["autodocs"],
  component: Button,
  args: {
    children: "Crear competición",
    dense: false,
    size: "default",
    variant: "default",
  },
  argTypes: {
    dense: { control: "boolean" },
    size: {
      control: "select",
      options: ["default", "icon"],
    },
    variant: {
      control: "select",
      options: ["default", "secondary", "outline", "ghost", "destructive", "link"],
    },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const ClosedVariants: Story = {
  render: () => (
    <div {...applyProps(undefined, undefined, styles.panel)}>
      <Button dense>
        <PlusIcon size={16} aria-hidden />
        Crear competición
      </Button>
      <Button dense variant="secondary">
        <FloppyDiskIcon size={16} aria-hidden />
        Guardar borrador
      </Button>
      <Button dense variant="outline">
        <DownloadSimpleIcon size={16} aria-hidden />
        Exportar
      </Button>
      <Button dense variant="ghost">
        Cancelar
      </Button>
      <Button dense aria-label="Buscar" size="icon" variant="outline">
        <MagnifyingGlassIcon size={16} aria-hidden />
      </Button>
      <TextLink standalone href="#reglamento">
        Ver reglamento
      </TextLink>
      <Button dense variant="link">
        <ArrowClockwiseIcon size={16} aria-hidden />
        Reintentar
      </Button>
      <Button dense destructiveTrigger variant="destructive">
        <TrashIcon size={16} aria-hidden />
        Eliminar
      </Button>
    </div>
  ),
};

export const GroupedActions: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole("button", { name: "Más acciones" });
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const page = within(canvasElement.ownerDocument.body);
    const menu = await page.findByRole("menu", { name: "Borrador" });
    await waitFor(() => expect(menu).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  },
  render: () => (
    <div {...applyProps(undefined, undefined, styles.panel)}>
      <Button dense>
        <PlusIcon size={16} aria-hidden /> Crear competición
      </Button>
      <DropdownMenu>
        <DropdownMenuActionsTrigger label="Más acciones" />
        <DropdownMenuContent align="end" contextLabel="Borrador">
          <DropdownMenuItem>
            <FloppyDiskIcon size={16} aria-hidden />
            Guardar borrador
          </DropdownMenuItem>
          <DropdownMenuItem>
            <DownloadSimpleIcon size={16} aria-hidden />
            Exportar
          </DropdownMenuItem>
          <DropdownMenuItem destructive>
            <TrashIcon size={16} aria-hidden />
            Eliminar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  ),
};

export const States: Story = {
  render: () => (
    <div {...applyProps(undefined, undefined, styles.panel)}>
      <Button dense disabled>
        Crear competición
      </Button>
      <Button dense disabled aria-busy>
        Creando…
      </Button>
      <Button dense variant="destructive">
        Confirmar eliminación
      </Button>
    </div>
  ),
};

export const UniversalAndDense: Story = {
  render: () => (
    <div {...applyProps(undefined, undefined, styles.stack)}>
      <div {...applyProps(undefined, undefined, styles.group)}>
        <p {...applyProps(undefined, undefined, typography.label, styles.muted)}>
          Universal · 44 px
        </p>
        <div {...applyProps(undefined, undefined, styles.row)}>
          <Button>
            <GearIcon />
            Configurar torneo
          </Button>
          <Button aria-label="Configuración" size="icon" variant="outline">
            <GearIcon />
          </Button>
        </div>
      </div>
      <div {...applyProps(undefined, undefined, styles.group)}>
        <p {...applyProps(undefined, undefined, typography.label, styles.muted)}>
          Dense · 36 px en desktop
        </p>
        <div {...applyProps(undefined, undefined, styles.row)}>
          <Button dense variant="outline">
            Editar fila
          </Button>
          <Button aria-label="Editar configuración" dense size="icon" variant="ghost">
            <GearIcon />
          </Button>
        </div>
      </div>
    </div>
  ),
};

export const MarketingCta: Story = {
  render: () => (
    <div {...applyProps(undefined, undefined, styles.marketing)}>
      <Button>
        Organiza tu torneo
        <ButtonIcon>
          <ArrowUpRightIcon />
        </ButtonIcon>
      </Button>
    </div>
  ),
};
