import type { Meta, StoryObj } from "@storybook/react-vite";
import { Heading } from "./heading.tsx";

const meta = {
  title: "Components/Typography/Heading",
  tags: ["autodocs"],
  component: Heading,
  parameters: { layout: "padded" },
  args: {
    children: "Clasificación oficial",
    as: "h2",
  },
  argTypes: {
    as: {
      control: "select",
      options: ["h2", "h3", "h4", "h5", "h6"],
    },
  },
} satisfies Meta<typeof Heading>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const Levels: Story = {
  render: () => (
    <>
      <Heading as="h2">Jornada 4</Heading>
      <Heading as="h3">Grupo A</Heading>
      <Heading as="h4">Nova FC vs Atlas</Heading>
    </>
  ),
};
