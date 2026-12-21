import type { Meta, StoryObj } from "@storybook/react-vite";
import * as stylex from "@stylexjs/stylex";
import { applyProps, typography } from "@futrob/ui";
import { colors } from "#styles/tokens.stylex";

import { Avatar, AvatarFallback, AvatarImage } from "../components/avatar";

const portrait = new URL("./avatar-portrait.svg", import.meta.url).href;

const styles = stylex.create({
  row: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingInline: "0.75rem",
    paddingBlock: "0.5rem",
  },
  avatar: {
    width: "2rem",
    height: "2rem",
  },
  copy: {
    display: "grid",
    minWidth: 0,
    gap: "0.125rem",
  },
  name: { fontWeight: 600 },
  muted: { color: colors.mutedForeground },
});

const meta = {
  title: "Components/Data display/Avatar",
  tags: ["autodocs"],
  component: Avatar,
  parameters: { layout: "centered" },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithImage: Story = {
  render: () => (
    <Avatar>
      <AvatarImage alt="David Vargas" src={portrait} />
      <AvatarFallback>DV</AvatarFallback>
    </Avatar>
  ),
};

export const FallbackOnly: Story = {
  render: () => (
    <Avatar>
      <AvatarFallback>SL</AvatarFallback>
    </Avatar>
  ),
};

export const ImageErrorFallsBack: Story = {
  render: () => (
    <Avatar>
      <AvatarImage alt="Sofía Lara" src="data:image/png;base64,AA==" />
      <AvatarFallback>SL</AvatarFallback>
    </Avatar>
  ),
};

export const DenseRow: Story = {
  render: () => (
    <div {...applyProps(undefined, undefined, styles.row)}>
      <Avatar aria-hidden="true" className={styles.avatar}>
        <AvatarImage alt="David Vargas" src={portrait} />
        <AvatarFallback>DV</AvatarFallback>
      </Avatar>
      <div {...applyProps(undefined, undefined, styles.copy)}>
        <span {...applyProps(undefined, undefined, styles.name)}>David Vargas</span>
        <span {...applyProps(undefined, undefined, typography.caption, styles.muted)}>
          Delantero · Cuervos FC
        </span>
      </div>
    </div>
  ),
};
