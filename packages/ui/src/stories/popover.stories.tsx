import { TrophyIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "../components/button";
import { Popover, PopoverContent, PopoverDescription, PopoverTrigger } from "../components/popover";

const meta = {
  title: "Components/Overlays/Popover",
  tags: ["autodocs"],
  component: Popover,
  parameters: { layout: "centered" },
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: () => (
    <Popover mobileSheet>
      <PopoverTrigger render={<Button dense variant="outline" />}>Ver criterio</PopoverTrigger>
      <PopoverContent
        header={{
          title: "Resultado aprobado",
          icon: <TrophyIcon size={18} aria-hidden />,
          closeLabel: "Cerrar",
        }}
      >
        <PopoverDescription>
          El marcador fue auditado por el staff y ya alimenta estadísticas oficiales.
        </PopoverDescription>
      </PopoverContent>
    </Popover>
  ),
};
