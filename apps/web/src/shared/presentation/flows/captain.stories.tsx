import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flow, installFlowApi } from "./flow.tsx";

const meta = {
  title: "Flows/Captain",
  component: Flow,
  parameters: { layout: "fullscreen" },
  beforeEach: installFlowApi,
  argTypes: {
    profile: { control: false },
    start: { control: false },
    seed: { control: false },
    locale: { control: "inline-radio", options: ["es", "en"] },
  },
  args: { profile: "Captain", locale: "es", start: "/captain" },
} satisfies Meta<typeof Flow>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {
  name: "Mi equipo y jornada",
  args: { start: "/captain", seed: "ready" },
};
export const Invitations: Story = {
  name: "Invitar, aceptar y gestionar plantilla",
  args: { start: "/captain/invite", seed: "ready" },
};
export const Vice: Story = {
  name: "Invitar como subcapitán",
  args: { start: "/captain/invite", seed: "vice" },
};
export const Selection: Story = {
  name: "Sincronizar, proponer y confirmar",
  args: { start: "/match", seed: "ready" },
};
export const SingleMatch: Story = {
  name: "Selección EA · partido individual",
  args: { start: "/match", seed: "single" },
};
export const TwoLegs: Story = {
  name: "Selección EA · ida y vuelta",
  args: { start: "/match", seed: "two-legs" },
};
export const Retry: Story = {
  name: "Recuperar sincronización",
  args: { start: "/match", seed: "error" },
};
export const Reschedule: Story = {
  name: "Negociar nueva fecha",
  args: { start: "/reschedule", seed: "ready" },
};
export const Denied: Story = {
  name: "Sin acceso al equipo",
  args: { start: "/captain", seed: "denied" },
};

export const Handover: Story = {
  name: "Demostración · transferir capitanía",
  args: { start: "/captain/invite", seed: "ready" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ["Crear enlace", "Aceptar como jugador", "Transferir capitanía"])
      await userEvent.click(await canvas.findByRole("button", { name }));
    await expect(await canvas.findByText(/Como subcapitán/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Retirar jugador" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Reiniciar" }));
    await expect(await canvas.findByRole("button", { name: "Crear enlace" })).toBeVisible();
  },
};

export const Dispute: Story = {
  name: "Demostración · recuperar sincronización y resolver disputa",
  args: { start: "/match", seed: "error" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of [
      "Reintentar sincronización",
      /^Elegir partido de las 20:04/,
      "Revisar selección",
      "Enviar al rival",
      "Disputar resultado",
      "Tomar el caso como organizador",
      "Aprobar resultado",
      "Ver resultado público",
    ]) {
      await userEvent.click(await canvas.findByRole("button", { name }));
    }
    await expect(await canvas.findByText("Resultado oficial")).toBeVisible();
  },
};

export const EditSeries: Story = {
  name: "Demostración · corregir el orden de ida y vuelta",
  args: { start: "/match", seed: "two-legs" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = (name: string | RegExp) => canvas.findByRole("button", { name });
    const review = await button("Revisar selección");
    const first = await button(/^Elegir partido de las 20:04/);
    const second = await button(/^Elegir partido de las 20:26/);
    const third = await button(/^Elegir partido de las 20:51/);
    await userEvent.click(first);
    await expect(first).toHaveAccessibleName(/^Quitar partido de las 20:04/);
    await expect(first).toHaveTextContent("Quitar");
    await expect(canvas.getByText("1 de 2 elegidos")).toBeVisible();
    await expect(review).toBeDisabled();
    await userEvent.click(third);
    await expect(canvas.getByText("2 de 2 elegidos")).toBeVisible();
    await expect(second).toBeDisabled();
    await expect(review).toBeEnabled();
    await userEvent.click(await button(/^Quitar partido de las 20:04/));
    await expect(first).toHaveAccessibleName(/^Elegir partido de las 20:04/);
    await expect(first).toHaveTextContent("Elegir");
    await expect(second).toBeEnabled();
    await expect(review).toBeDisabled();
    await userEvent.click(second);
    await userEvent.click(review);
    await expect(await canvas.findByRole("main")).toHaveTextContent(
      /Partido 1\s*0 – 2\s*Partido 2\s*1 – 0/,
    );
    await userEvent.click(await button("Corregir selección"));
    await expect(await button(/^Quitar partido de las 20:51/)).toHaveTextContent("Quitar");
    await expect(await button(/^Quitar partido de las 20:26/)).toHaveTextContent("Quitar");
    await expect(await button(/^Elegir partido de las 20:04/)).toBeDisabled();
  },
};
