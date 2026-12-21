import type { ComponentProps } from "react";
import * as stylex from "@stylexjs/stylex";
import { CheckCircleIcon, InfoIcon, WarningCircleIcon, WarningIcon } from "@phosphor-icons/react";

import { applyProps, applyStyles, type HostClassName } from "#styles/apply";
import { colors } from "#styles/tokens.stylex";
import { elevation } from "#styles/elevation";
import type { Icon } from "#lib/icon";

const styles = stylex.create({
  base: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: "auto minmax(0,1fr)",
    alignItems: "center",
    width: "100%",
    minWidth: 0,
    columnGap: "0.75rem",
    borderRadius: "var(--corner-lg)",
    paddingBlock: "0.5rem",
    paddingInline: "0.875rem",
    backgroundColor: colors.surface,
    backgroundImage:
      "linear-gradient(110deg, color-mix(in oklab, var(--alert-accent) 6%, transparent), transparent 55%)",
    color: colors.foreground,
    fontSize: "var(--text-sm)",
    lineHeight: "1.25rem",
    overflowWrap: "anywhere",
  },
  flat: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "color-mix(in oklab, var(--foreground) 6%, transparent)",
  },
  defaultVariant: { "--alert-accent": colors.mutedForeground },
  info: { "--alert-accent": colors.info },
  success: { "--alert-accent": colors.success },
  warning: { "--alert-accent": colors.warning },
  destructive: { "--alert-accent": colors.danger },
  primary: { "--alert-accent": colors.primary },
  badge: {
    display: "grid",
    alignSelf: "start",
    placeItems: "center",
    width: "2rem",
    height: "2rem",
    marginBlock: "0.125rem",
    borderRadius: "var(--corner-lg)",
    color: "var(--alert-accent)",
    backgroundColor: "color-mix(in srgb, currentColor 12%, transparent)",
  },
  content: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr)",
    minWidth: 0,
    rowGap: "0.125rem",
  },
  title: { fontWeight: "var(--font-weight-semibold)", lineHeight: 1.3 },
  description: { lineHeight: 1.4, color: colors.mutedForeground },
});

const variants = {
  default: { style: styles.defaultVariant, icon: InfoIcon },
  info: { style: styles.info, icon: InfoIcon },
  success: { style: styles.success, icon: CheckCircleIcon },
  warning: { style: styles.warning, icon: WarningIcon },
  destructive: { style: styles.destructive, icon: WarningCircleIcon },
  primary: { style: styles.primary, icon: InfoIcon },
} as const;

export type AlertVariant = keyof typeof variants;
export type AlertElevation = "flat" | "elevated";

type BlockProps = Omit<ComponentProps<"div">, "className"> & { className?: HostClassName };

function Alert({
  className,
  style,
  elevation: elevationProp = "flat",
  variant = "default",
  icon: BadgeIcon = variants[variant].icon,
  children,
  ...props
}: BlockProps & {
  elevation?: AlertElevation;
  variant?: AlertVariant;
  icon?: Icon;
}) {
  return (
    <div
      data-slot="alert"
      data-elevation={elevationProp}
      data-variant={variant}
      role="alert"
      {...applyProps(
        className,
        style,
        styles.base,
        variants[variant].style,
        elevationProp === "elevated" ? elevation.md : styles.flat,
      )}
      {...props}
    >
      <span aria-hidden="true" {...applyStyles(styles.badge)}>
        <BadgeIcon size={20} />
      </span>
      <div {...applyStyles(styles.content)}>{children}</div>
    </div>
  );
}

function AlertTitle({ className, style, ...props }: BlockProps) {
  return <div data-slot="alert-title" {...applyProps(className, style, styles.title)} {...props} />;
}

function AlertDescription({ className, style, ...props }: BlockProps) {
  return (
    <div
      data-slot="alert-description"
      {...applyProps(className, style, styles.description)}
      {...props}
    />
  );
}

export { Alert, AlertDescription, AlertTitle };
