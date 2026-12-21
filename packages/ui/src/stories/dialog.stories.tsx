import type { Meta, StoryObj } from "@storybook/react-vite";
import * as stylex from "@stylexjs/stylex";
import { applyProps } from "@futrob/ui";

import { Button } from "../components/button";
import {
  Dialog,
  DialogClose,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../components/dialog";
import { Input } from "../components/input";

const styles = stylex.create({
  scores: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: "0.75rem",
  },
});

const meta = {
  title: "Components/Overlays/Dialog",
  tags: ["autodocs"],
  component: Dialog,
  parameters: { layout: "centered" },
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EnglishCloseLabel: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>Review result</DialogTrigger>
      <DialogContent closeLabel="Close">
        <DialogHeader>
          <DialogTitle>Review result</DialogTitle>
          <DialogDescription>Close this dialog to return to the encounter.</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  ),
};

export const Playground: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>Editar partido</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar marcador</DialogTitle>
          <DialogDescription>Revisa el resultado antes de enviarlo a auditoría.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div {...applyProps(undefined, undefined, styles.scores)}>
            <Input aria-label="Goles del equipo local" defaultValue="3" type="number" />
            <Input aria-label="Goles del equipo visitante" defaultValue="1" type="number" />
          </div>
        </DialogBody>
        <DialogFooter>
          <DialogClose render={<Button dense variant="ghost" />}>Cancelar</DialogClose>
          <DialogClose render={<Button dense />}>Guardar</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};
