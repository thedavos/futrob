import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  ArrowsClockwiseIcon,
  CheckSquareIcon,
  CircleDashedIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyProps, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import type { ComponentProps, ReactNode } from "react";

import { QueueTaskItem } from "./queue-task-item.tsx";

const styles = stylex.create({
  states: {
    display: "flex",
    flexDirection: "column",
    gap: "1.5rem",
  },
  density: {
    display: "flex",
    flexWrap: "wrap",
    gap: "1.5rem",
  },
  panel: {
    display: "flex",
    width: "18rem",
    flexDirection: "column",
    gap: "1rem",
    borderRadius: "var(--corner-2xl)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: "0.75rem",
  },
  heading: {
    paddingInline: "0.625rem",
    fontWeight: 600,
    textWrap: "pretty",
    color: colors.mutedForeground,
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: "0.5rem",
  },
  railWrap: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
  },
  rail: {
    width: "fit-content",
    borderRadius: "var(--corner-2xl)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: "0.5rem",
  },
});

type StoryArgs = ComponentProps<typeof QueueTaskItem>;

const meta = {
  title: "Product/Shell/Queue task item",
  component: QueueTaskItem,
  parameters: { layout: "padded" },
  args: {
    icon: CheckSquareIcon,
    title: "Confirmar selección",
    subtitle: "Nova FC vs Atlas · J4",
    meta: "14h",
    tone: "default",
    dense: true,
    compact: false,
    active: false,
    disabled: false,
  },
  argTypes: {
    icon: { control: false },
    tone: {
      control: "select",
      options: ["default", "urgent", "waiting", "resolved"],
    },
    href: { control: "text" },
    onClick: { action: "click" },
  },
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  decorators: [
    (Story) => (
      <QueuePanel label="Pendientes">
        <Story />
      </QueuePanel>
    ),
  ],
};

export const States: Story = {
  name: "States",
  render: () => (
    <div {...applyProps(undefined, undefined, styles.states)}>
      <QueuePanel label="default / active / disabled / resolved">
        <QueueTaskItem
          icon={CheckSquareIcon}
          meta="14h"
          subtitle="Nova FC vs Atlas · J4"
          title="Confirmar selección"
        />
        <QueueTaskItem
          active
          icon={CheckSquareIcon}
          meta="14h"
          subtitle="Nova FC vs Atlas · J4"
          title="Confirmar selección"
        />
        <QueueTaskItem
          disabled
          icon={CheckSquareIcon}
          meta="14h"
          subtitle="Nova FC vs Atlas · J4"
          title="Confirmar selección"
        />
        <QueueTaskItem
          disabled
          icon={CheckSquareIcon}
          meta="hecha"
          subtitle="Esta tarea ya no está pendiente"
          title="Confirmar selección"
          tone="resolved"
        />
      </QueuePanel>
      <QueuePanel label="tone">
        <QueueTaskItem
          icon={CheckSquareIcon}
          meta="14h"
          subtitle="Nova FC vs Atlas · J4"
          title="default"
          tone="default"
        />
        <QueueTaskItem
          icon={WarningCircleIcon}
          meta="urg"
          subtitle="Nova FC vs Atlas · J4"
          title="urgent"
          tone="urgent"
        />
        <QueueTaskItem
          icon={CircleDashedIcon}
          meta="18h"
          subtitle="Nova FC vs Atlas · J4"
          title="waiting"
          tone="waiting"
        />
        <QueueTaskItem
          disabled
          icon={CheckSquareIcon}
          meta="hecha"
          subtitle="Nova FC vs Atlas · J4"
          title="resolved"
          tone="resolved"
        />
      </QueuePanel>
    </div>
  ),
};

export const Density: Story = {
  name: "Density",
  render: () => (
    <div {...applyProps(undefined, undefined, styles.density)}>
      <QueuePanel label="dense (default shell)">
        <QueueTaskItem
          dense
          icon={CheckSquareIcon}
          meta="14h"
          subtitle="Nova FC vs Atlas · J4"
          title="Confirmar selección"
        />
      </QueuePanel>
      <QueuePanel label="default control height">
        <QueueTaskItem
          dense={false}
          icon={CheckSquareIcon}
          meta="14h"
          subtitle="Nova FC vs Atlas · J4"
          title="Confirmar selección"
        />
      </QueuePanel>
      <QueuePanel label="compact / icon rail" rail>
        <QueueTaskItem
          compact
          icon={CheckSquareIcon}
          subtitle="Nova FC vs Atlas · J4"
          title="Confirmar selección"
        />
        <QueueTaskItem
          compact
          icon={ArrowsClockwiseIcon}
          subtitle="Titans vs Orion · P1"
          title="Responder reprogramación"
        />
        <QueueTaskItem
          compact
          icon={WarningCircleIcon}
          subtitle="Nova FC vs Atlas · J4"
          title="Resolver desacuerdo"
          tone="urgent"
        />
      </QueuePanel>
    </div>
  ),
};

export const AsLink: Story = {
  name: "As link",
  args: {
    href: "/orgs/org_1/competitions/cmp_1/encounters/enc_1/selection",
    title: "Confirmar selección",
    subtitle: "Nova FC vs Atlas · J4",
    meta: "14h",
    icon: CheckSquareIcon,
  },
  decorators: [
    (Story) => (
      <QueuePanel label="Pendientes">
        <Story />
      </QueuePanel>
    ),
  ],
};

function QueuePanel({
  children,
  className,
  label,
  rail = false,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly label: string;
  readonly rail?: boolean;
}) {
  const heading = (
    <p {...applyProps(undefined, undefined, typography.label, styles.heading)}>{label}</p>
  );
  const list = <ul {...applyProps(undefined, undefined, styles.list)}>{children}</ul>;

  if (rail) {
    return (
      <div {...applyProps(className, undefined, styles.railWrap)}>
        {heading}
        <div {...applyProps(undefined, undefined, styles.rail)}>{list}</div>
      </div>
    );
  }

  return (
    <div {...applyProps(className, undefined, styles.panel)}>
      <p {...applyProps(undefined, undefined, typography.label, styles.heading)}>{label}</p>
      {list}
    </div>
  );
}
