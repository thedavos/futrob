import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Skeleton, Stat, StatGroup, StatLabel, type Icon } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { MetricStatValue } from "@/shared/presentation/stats/metric-stat-value.tsx";

const narrow = "@container home-trio (max-width: 35rem)";
const styles = stylex.create({
  group: {
    display: "grid",
    width: "100%",
    alignItems: "stretch",
    columnGap: { default: "0.5rem", [media.lg]: "0.625rem" },
    rowGap: { default: "0.5rem", [media.lg]: "0.625rem" },
  },
  group3: {
    containerType: "inline-size",
    containerName: "home-trio",
    gridTemplateColumns: "repeat(3,minmax(0,1fr))",
  },
  group4: {
    gridTemplateColumns: {
      default: "repeat(2,minmax(0,1fr))",
      [media.lg]: "repeat(4,minmax(0,1fr))",
    },
  },
  panel: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    containerType: "inline-size",
    height: "100%",
    minWidth: 0,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: "var(--corner-lg)",
    backgroundColor: colors.surface,
    paddingBlock: { default: "0.625rem", [narrow]: "0.5rem" },
    paddingInline: {
      default: "0.75rem",
      "@container (max-width: 18rem)": "0.5rem",
      [media.lg]: "0.875rem",
      [narrow]: "0.125rem",
    },
    display: "grid",
    gridTemplateColumns: { default: "minmax(0,1fr) auto", [narrow]: "minmax(0,1fr)" },
    alignItems: "center",
    alignContent: "center",
    justifyItems: { default: "start", [narrow]: "center" },
    textAlign: { default: "start", [narrow]: "center" },
    rowGap: { default: "0.25rem", [narrow]: "0.125rem" },
    columnGap: "0.25rem",
  },
  pitch: {
    position: "absolute",
    pointerEvents: "none",
    zIndex: -1,
    width: "6.125rem",
    height: "5.375rem",
    insetInlineEnd: "-2.125rem",
    insetBlockEnd: "-1.8125rem",
    transform: {
      default: "rotate(-28deg)",
      [stylex.when.ancestor(":nth-child(even)")]: "rotate(28deg) scaleX(-1)",
    },
    color: colors.primary,
    opacity: 0.085,
  },
  short: { display: { default: "none", [narrow]: "inline" } },
  long: { display: { default: "inline", [narrow]: "none" } },
  label: { gridColumn: "1 / -1", overflowWrap: "anywhere" },
  icon: {
    display: "grid",
    placeItems: "center",
    width: { default: "1.75rem", [narrow]: "1.125rem" },
    height: { default: "1.75rem", [narrow]: "1.125rem" },
    gridRow: { default: 2, [narrow]: 1 },
    gridColumn: { default: 2, [narrow]: 1 },
    borderRadius: "var(--corner-md)",
    backgroundColor: {
      default: "color-mix(in oklab, var(--primary) 9%, transparent)",
      [narrow]: "transparent",
    },
    color: colors.primary,
  },
  value: { fontSize: { default: "var(--text-3xl)", [narrow]: "var(--text-2xl)" }, lineHeight: 1 },
  unavailable: {
    fontSize: { default: "var(--text-lg)", [narrow]: "var(--typo-body-size)" },
    lineHeight: { default: "var(--text-3xl)", [narrow]: "var(--text-2xl)" },
    whiteSpace: "normal",
    overflowWrap: "anywhere",
  },
  valueSkeleton: {
    width: "min(2.5rem,100%)",
    height: { default: "var(--text-3xl)", [narrow]: "var(--text-2xl)" },
  },
  skeleton: {
    height: { default: "4.5rem", [narrow]: "4.9375rem" },
    width: "100%",
    borderRadius: "var(--corner-lg)",
  },
});

export type HomeKpiColumns = 3 | 4;

export function HomeKpiGroup({
  children,
  columns = 4,
}: {
  readonly children: ReactNode;
  readonly columns?: HomeKpiColumns;
}) {
  return (
    <StatGroup className={[styles.group, columns === 3 ? styles.group3 : styles.group4]}>
      {children}
    </StatGroup>
  );
}

export function HomeKpiSkeletonGroup({
  columns = 4,
  count = columns,
  label,
}: {
  readonly columns?: HomeKpiColumns;
  readonly count?: number;
  readonly label: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-label={label}
      role="status"
      {...applyStyles(styles.group, columns === 3 ? styles.group3 : styles.group4)}
    >
      {Array.from({ length: count }, (_, index) => (
        <Skeleton className={styles.skeleton} key={index} />
      ))}
    </div>
  );
}

export function HomeKpiStat({
  emptyLabel,
  icon: Glyph,
  label,
  shortLabel,
  loading = false,
  value,
}: {
  readonly emptyLabel: string;
  readonly icon: Icon;
  readonly label: ReactNode;
  readonly shortLabel?: string;
  readonly loading?: boolean;
  readonly value: string | null;
}) {
  return (
    <Stat className={[styles.panel, stylex.defaultMarker()]}>
      <svg
        aria-hidden="true"
        viewBox="0 0 100 90"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        {...applyStyles(styles.pitch)}
      >
        <path d="M12 4H99V86H12z M12 20H43V70H12 M12 32H25V58H12 M43 32a16 16 0 0 1 0 26" />
        <circle cx="34" cy="45" r="1.4" fill="currentColor" />
      </svg>
      <StatLabel className={styles.label}>
        {shortLabel ? (
          <>
            <span {...applyStyles(styles.long)}>{label}</span>
            <span {...applyStyles(styles.short)}>{shortLabel}</span>
          </>
        ) : (
          label
        )}
      </StatLabel>
      {loading ? (
        <Skeleton className={styles.valueSkeleton} />
      ) : (
        <MetricStatValue
          emptyLabel={emptyLabel}
          size="default"
          value={value}
          className={value === null ? styles.unavailable : styles.value}
        />
      )}
      <span aria-hidden {...applyStyles(styles.icon)}>
        <Glyph size={18} />
      </span>
    </Stat>
  );
}
