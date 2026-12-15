import type { Meta, StoryObj } from "@storybook/react-vite";
import * as stylex from "@stylexjs/stylex";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
  applyProps,
  Button,
} from "@futrob/ui";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/select";

const styles = stylex.create({
  scrollablePage: { minHeight: "150vh", paddingTop: "25vh", textAlign: "center" },
  wide: { width: "14rem" },
  dense: { width: "10rem" },
});

const meta = {
  title: "Components/Forms/Select",
  tags: ["autodocs"],
  component: Select,
  parameters: { layout: "centered" },
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: () => (
    <Select defaultValue="ps5">
      <SelectTrigger aria-label="Plataforma" {...applyProps(undefined, undefined, styles.wide)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="ps5">PlayStation</SelectItem>
        <SelectItem value="xbox">Xbox</SelectItem>
        <SelectItem value="pc">PC</SelectItem>
      </SelectContent>
    </Select>
  ),
};

export const Dense: Story = {
  render: () => (
    <Select defaultValue="a">
      <SelectTrigger aria-label="Cancha" dense {...applyProps(undefined, undefined, styles.dense)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="a">Cancha A</SelectItem>
        <SelectItem value="b">Cancha B</SelectItem>
      </SelectContent>
    </Select>
  ),
};

export const InDialog: Story = {
  parameters: { layout: "fullscreen" },
  render: () => (
    <div {...applyProps(undefined, undefined, styles.scrollablePage)}>
      <AdaptiveDialog>
        <AdaptiveDialogTrigger render={<Button variant="outline" />}>
          Elegir cancha
        </AdaptiveDialogTrigger>
        <AdaptiveDialogContent>
          <AdaptiveDialogHeader>
            <AdaptiveDialogTitle>Elegir cancha</AdaptiveDialogTitle>
          </AdaptiveDialogHeader>
          <AdaptiveDialogBody>
            <Select defaultValue="a" items={{ a: "Cancha A", b: "Cancha B" }}>
              <SelectTrigger aria-label="Cancha">
                <SelectValue />
              </SelectTrigger>
              <SelectContent positionMethod="fixed">
                <SelectItem value="a">Cancha A</SelectItem>
                <SelectItem value="b">Cancha B</SelectItem>
              </SelectContent>
            </Select>
          </AdaptiveDialogBody>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const doc = canvasElement.ownerDocument;
    const view = doc.defaultView!;
    const page = within(doc.body);
    const trigger = within(canvasElement).getByRole("button", { name: "Elegir cancha" });
    trigger.focus();
    const start = view.scrollY;
    await userEvent.keyboard("{Enter}");
    const picker = await page.findByRole("combobox", { name: "Cancha" });
    await waitFor(() => expect(picker).toHaveFocus());
    await userEvent.keyboard("{Enter}");
    const first = await page.findByRole("option", { name: "Cancha A" });
    await waitFor(() => expect(first).toHaveFocus());
    await userEvent.keyboard("{ArrowDown}");
    const second = page.getByRole("option", { name: "Cancha B" });
    await waitFor(() => expect(second).toHaveFocus());
    // Bringing a portaled option into view must leave the document behind the dialog still.
    second.scrollIntoView();
    await expect(view.scrollY).toBe(start);
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(picker).toHaveFocus());
    await expect(picker).toHaveTextContent("Cancha B");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(view.scrollY).toBe(start);
  },
};
