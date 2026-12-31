import { userEvent, within } from "storybook/test";

/** Only for a change of actor or a destination outside the page's own navigation. */
export async function goToStep(canvasElement: HTMLElement, label: string) {
  const canvas = within(canvasElement);
  const page = within(canvasElement.ownerDocument.body);
  await userEvent.click(await canvas.findByRole("combobox", { name: "Paso de la simulación" }));
  await userEvent.click(await page.findByRole("option", { name: label }));
}
