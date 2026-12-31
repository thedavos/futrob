import { goToStep } from "./journey.ts";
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
  args: { start: "/captain", seed: "ready" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByLabelText("Rol de Vale Nueve"));
    await userEvent.click(await page.findByRole("option", { name: "Capitán" }));
    const dialog = within(await page.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Transferir capitanía" }));
    await expect(await canvas.findByRole("row", { name: /Vale Nueve.*Capitán/ })).toBeVisible();
    await expect(canvas.queryByLabelText("Rol de Vale Nueve")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Reiniciar" }));
    await expect(await canvas.findByLabelText("Rol de Vale Nueve")).toBeVisible();
  },
};
export const Dispute: Story = {
  name: "Demostración · recuperar sincronización y resolver disputa",
  args: { start: "/match", seed: "error" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      page = within(canvasElement.ownerDocument.body);
    const click = async (name: string) =>
      userEvent.click(await canvas.findByRole("button", { name }));
    await click("Reintentar con EA");
    await userEvent.click(
      (await canvas.findAllByRole("button", { name: "Usar en partido 1" }))[0]!,
    );
    await click("Proponer selección");
    await userEvent.click(await page.findByRole("button", { name: "Enviar propuesta" }));
    const decide = async (trigger: string, confirm: string) => {
      await click(trigger);
      const dialog = within(await page.findByRole("dialog"));
      if (confirm === "Aprobar propuesta")
        await userEvent.click((await dialog.findAllByRole("radio"))[0]!);
      await userEvent.type(
        dialog.getByRole("textbox", { name: "Motivo" }),
        "Verificación del partido por ambos equipos",
      );
      await userEvent.click(dialog.getByRole("button", { name: confirm }));
    };
    await decide("Rechazar", "Rechazar propuesta");
    await decide("Tomar el caso", "Tomar el caso");
    await decide("Aprobar una propuesta", "Aprobar propuesta");
    await goToStep(canvasElement, "Resultado oficial");
    await expect(await canvas.findByRole("img", { name: /Resultado oficial/ })).toBeVisible();
  },
};
export const EditSeries: Story = {
  name: "Demostración · corregir el orden de ida y vuelta",
  args: { start: "/match", seed: "two-legs" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      page = within(canvasElement.ownerDocument.body);
    const assign = async (slot: number, index: number) =>
      userEvent.click(
        (await canvas.findAllByRole("button", { name: "Usar en partido " + slot }))[index]!,
      );
    await assign(1, 0);
    await assign(2, 1);
    const review = await canvas.findByRole("button", { name: "Proponer selección" });
    await userEvent.click(review);
    const first = within(await page.findByRole("dialog"));
    await expect(first.getByRole("group", { name: "Partidos que envías" })).toHaveTextContent(
      /Partido 1: Cuervos FC 1–0 Maderas FC/,
    );
    await userEvent.click(first.getByRole("button", { name: "Cancelar" }));
    await userEvent.click(
      await canvas.findByRole("button", { name: "Quitar partido EA del partido 1" }),
    );
    await expect(review).toBeDisabled();
    await assign(1, 2);
    await userEvent.click(review);
    const corrected = within(await page.findByRole("dialog"));
    await expect(corrected.getByRole("group", { name: "Partidos que envías" })).toHaveTextContent(
      /Partido 1: Cuervos FC 3–3 Maderas FC/,
    );
  },
};
