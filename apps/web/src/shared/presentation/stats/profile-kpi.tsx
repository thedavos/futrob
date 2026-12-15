import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Skeleton, Stat, StatGroup, StatLabel, type Icon } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { MetricStatValue } from "@/shared/presentation/stats/metric-stat-value.tsx";

/** Decorative marker beside the label / value / hint stack. */
const KPI_ICON_SIZE = 32;

const styles = stylex.create({
  group: {
    display: "grid",
    width: "100%",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "repeat(2, minmax(0, 1fr))",
      [media.lg]: "repeat(4, minmax(0, 1fr))",
    },
    columnGap: "1rem",
    rowGap: "1rem",
  },
  responsive: {
    containerType: "inline-size",
    containerName: "profile-kpi",
    overflowWrap: "anywhere",
  },
  panel: {
    height: "100%",
    minWidth: 0,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: "var(--corner-lg)",
    backgroundColor: colors.surface,
    padding: "1rem",
    gap: "0.5rem",
  },
  stack: {
    display: "grid",
    gridTemplateColumns: {
      default: "auto minmax(0, 1fr)",
      "@container profile-kpi (max-width: 11rem)": "minmax(0, 1fr)",
    },
    alignItems: "center",
    minWidth: 0,
    columnGap: "0.75rem",
  },
  iconCell: {
    display: { default: "block", "@container profile-kpi (max-width: 11rem)": "none" },
    gridColumn: "1",
    gridRow: "1 / -1",
    alignSelf: "center",
    color: colors.mutedForeground,
  },
  textCol: {
    gridColumn: { default: "2", "@container profile-kpi (max-width: 11rem)": "1" },
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    gap: "0.25rem",
  },
  value: {
    whiteSpace: { default: "nowrap", "@container profile-kpi (max-width: 11rem)": "normal" },
  },
  icon: {
    display: "block",
    width: "2rem",
    height: "2rem",
  },
  skeletonIcon: {
    width: "2rem",
    height: "2rem",
    borderRadius: "var(--corner-md)",
  },
  skeletonLabel: {
    width: "5.5rem",
    maxWidth: "100%",
    height: "0.875rem",
  },
  skeletonValue: {
    width: "4.5rem",
    maxWidth: "100%",
    height: "2rem",
  },
  skeletonHint: {
    width: "7.5rem",
    maxWidth: "100%",
    height: "0.875rem",
  },
});

/** Grid of the profile stat composition (design.md, "Composición Stat perfil"). */
export function ProfileKpiGroup({ children }: { readonly children: ReactNode }) {
  return <StatGroup className={styles.group}>{children}</StatGroup>;
}

/** Loading strip aligned with `ProfileKpiGroup` and `ProfileKpiStat` geometry. */
export function ProfileKpiSkeletonGroup({
  count = 4,
  label,
}: {
  readonly count?: number;
  readonly label: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-label={label}
      data-profile-kpi-skeleton={count}
      role="status"
      {...applyStyles(styles.group)}
    >
      {Array.from({ length: count }, (_, index) => (
        <div key={index} {...applyStyles(styles.panel)}>
          <div {...applyStyles(styles.stack)}>
            <span aria-hidden {...applyStyles(styles.iconCell)}>
              <Skeleton {...applyStyles(styles.skeletonIcon)} />
            </span>
            <div {...applyStyles(styles.textCol)}>
              <Skeleton {...applyStyles(styles.skeletonLabel)} />
              <Skeleton {...applyStyles(styles.skeletonValue)} />
              <Skeleton {...applyStyles(styles.skeletonHint)} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Profile tile: muted icon without an island, value and an optional hint with context. */
export function ProfileKpiStat({
  emptyLabel,
  hint,
  icon: Glyph,
  adaptToWidth = false,
  label,
  metric,
  value,
}: {
  readonly emptyLabel: string;
  readonly hint: ReactNode;
  readonly icon: Icon;
  readonly adaptToWidth?: boolean;
  readonly label: string;
  readonly metric?: string;
  readonly value: string | null;
}) {
  return (
    <Stat className={[styles.panel, adaptToWidth && styles.responsive]}>
      <div {...applyStyles(styles.stack)}>
        <span aria-hidden {...applyStyles(styles.iconCell)}>
          <Glyph aria-hidden size={KPI_ICON_SIZE} {...applyStyles(styles.icon)} />
        </span>
        <div {...applyStyles(styles.textCol)}>
          <StatLabel>{label}</StatLabel>
          <MetricStatValue
            className={styles.value}
            emptyLabel={emptyLabel}
            metric={metric}
            size="default"
            value={value}
          />
          {hint}
        </div>
      </div>
    </Stat>
  );
}
