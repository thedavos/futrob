import type { Meta, StoryObj } from "@storybook/react-vite";
import { InfoIcon } from "@phosphor-icons/react";

import { Button } from "../components/button";
import { InfoTooltip, Tooltip, TooltipProvider } from "../components/tooltip";

const meta = {
  title: "Components/Overlays/Tooltip",
  tags: ["autodocs"],
  component: Tooltip,
  parameters: { layout: "centered" },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: () => (
    <InfoTooltip
      trigger={
        <Button aria-label="Información de auditoría" size="icon" variant="ghost">
          <InfoIcon aria-hidden />
        </Button>
      }
      icon={<InfoIcon size={16} aria-hidden />}
    >
      La auditoría compara el reporte con los datos de EA.
    </InfoTooltip>
  ),
};
