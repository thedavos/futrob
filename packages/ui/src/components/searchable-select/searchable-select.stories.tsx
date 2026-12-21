import { useId, useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Field, FieldLabel } from "../field";
import { SearchableSelect } from "./searchable-select";

function Example(props: ComponentProps<typeof SearchableSelect>) {
  const [value, setValue] = useState(props.value);
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>País de facturación</FieldLabel>
      <SearchableSelect {...props} id={id} value={value} onValueChange={setValue} />
    </Field>
  );
}

const meta = {
  title: "Components/Forms/SearchableSelect",
  component: SearchableSelect,
  tags: ["autodocs"],
  args: {
    id: "country",
    items: [
      { label: "Argentina", value: "AR" },
      { label: "Bolivia", value: "BO" },
      { label: "Chile", value: "CL" },
      { label: "Colombia", value: "CO" },
      { label: "Ecuador", value: "EC" },
      { label: "España", value: "ES" },
      { label: "Uruguay", value: "UY" },
      { label: "México", value: "MX" },
      { label: "Perú", value: "PE" },
    ],
    searchLabel: "Buscar país",
    emptyLabel: "No se encontraron países.",
    value: "PE",
    onValueChange: () => {},
  },
  render: (args) => <Example key={args.value} {...args} />,
} satisfies Meta<typeof SearchableSelect>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole("combobox", { name: "País de facturación" });
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(trigger);
    const input = await body.findByPlaceholderText("Buscar país");
    await userEvent.type(input, "desconocido");
    await expect(await body.findByText("No se encontraron países.")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(trigger).toHaveTextContent("Perú");
    await userEvent.click(trigger);
    await userEvent.type(await body.findByPlaceholderText("Buscar país"), "mexico{Enter}");
    await expect(trigger).toHaveTextContent("México");
  },
};
export const Disabled: Story = { args: { disabled: true } };

export const ShortList: Story = {
  args: { items: meta.args.items.slice(1) },
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByRole("combobox", { name: "País de facturación" });
    await userEvent.click(trigger);
    const option = await body.findByRole("option", { name: "México" });
    await waitFor(() => expect(option).toBeVisible());
    await expect(body.queryByPlaceholderText("Buscar país")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect(trigger).toHaveTextContent("Perú");
  },
};
