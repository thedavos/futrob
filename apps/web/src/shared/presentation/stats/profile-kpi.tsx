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
  compactGroup: {
    gridTemplateColumns: {
      default: "repeat(2,minmax(0,1fr))",
      "@container (min-width: 44rem)": "repeat(4,minmax(0,1fr))",
    },
    columnGap: { default: "0.625rem", "@container (min-width: 44rem)": "0.875rem" },
    rowGap: { default: "0.625rem", "@container (min-width: 44rem)": "0.875rem" },
  },
  integratedGroup: {
    columnGap: 0,
    rowGap: "0.75rem",
    borderTopColor: colors.border,
    borderTopStyle: "solid",
    borderTopWidth: { default: 1, "@container (min-width: 57rem)": 0 },
    paddingTop: { default: "0.625rem", "@container (min-width: 57rem)": 0 },
  },
  integratedPanel: {
    backgroundColor: "transparent",
    borderRadius: 0,
    borderWidth: 0,
    borderInlineStartWidth: {
      default: 1,
      "@container (width < 44rem)": { default: 1, ":nth-child(odd)": 0 },
      "@container (44rem <= width < 57rem)": { default: 1, ":first-child": 0 },
    },
    paddingBlock: 0,
    paddingInlineStart: {
      default: "0.875rem",
      "@container (width < 44rem)": { default: "0.75rem", ":nth-child(odd)": 0 },
      "@container (44rem <= width < 57rem)": { default: "0.875rem", ":first-child": 0 },
    },
    paddingInlineEnd: { default: "0.75rem", ":last-child": 0 },
  },
  integratedStack: { position: "relative", width: "100%", gridTemplateColumns: "minmax(0,1fr)" },
  integratedText: { gridColumn: "1", gap: "0.125rem" },
  integratedLabel: {
    fontWeight: 600,
    paddingInlineEnd: { default: "1.25rem", "@container profile-kpi (max-width: 7rem)": 0 },
  },
  integratedCell: {
    position: "absolute",
    insetBlockStart: 0,
    insetInlineEnd: 0,
    display: { default: "block", "@container profile-kpi (max-width: 7rem)": "none" },
  },
  integratedIcon: { width: "1rem", height: "1rem" },
  integratedValue: {
    fontSize: "clamp(var(--text-base), 16cqi, var(--text-2xl))",
    lineHeight: 1,
    whiteSpace: "nowrap",
  },
  integratedEmpty: {
    fontSize: "var(--text-base)",
    lineHeight: "var(--text-2xl)",
    whiteSpace: "normal",
  },
  compactPanel: {
    borderRadius: "var(--corner-xl)",
    paddingBlock: { default: "0.75rem", "@container (min-width: 56rem)": "0.875rem" },
    paddingInline: { default: "0.75rem", "@container (min-width: 56rem)": "1rem" },
  },
  compactStack: {
    width: "100%",
    position: "relative",
    gridTemplateColumns: {
      default: "auto minmax(0,1fr)",
      "@container profile-kpi (max-width: 12rem)": "minmax(0,1fr)",
    },
  },
  compactCell: {
    display: { default: "grid", "@container profile-kpi (max-width: 7rem)": "none" },
    position: { default: "static", "@container profile-kpi (max-width: 12rem)": "absolute" },
    insetBlockStart: 0,
    insetInlineEnd: 0,
    placeItems: "center",
    width: { default: "2.875rem", "@container profile-kpi (max-width: 12rem)": "1rem" },
    height: { default: "2.875rem", "@container profile-kpi (max-width: 12rem)": "1rem" },
    borderRadius: "var(--corner-full)",
    color: colors.primary,
    backgroundColor: {
      default: "color-mix(in oklab, var(--primary) 16%, transparent)",
      "@container profile-kpi (max-width: 12rem)": "transparent",
    },
  },
  compactIcon: { width: "min(100%,1.5rem)", height: "min(100%,1.5rem)" },
  compactLabel: {
    fontWeight: 600,
    paddingInlineEnd: { default: 0, "@container profile-kpi (7rem < width <= 12rem)": "1.25rem" },
  },
  compactValue: {
    whiteSpace: "nowrap",
    fontSize: {
      default: "var(--text-3xl)",
      "@container profile-kpi (max-width: 12rem)": "var(--text-2xl)",
      "@container profile-kpi (max-width: 7rem)": "var(--text-xl)",
    },
  },
  longValue: {
    fontSize: {
      default: "clamp(var(--text-base), 11cqi, var(--text-3xl))",
      "@container profile-kpi (max-width: 12rem)":
        "clamp(var(--text-base), 16cqi, var(--text-2xl))",
    },
  },
  compactText: {
    gridColumn: { default: "2", "@container profile-kpi (max-width: 12rem)": "1" },
    gap: "0.125rem",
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
  skeletonValue: {
    width: "min(45%, 4rem)",
    height: "1.25rem",
    marginBlock: "0.25rem",
  },
  skeletonHint: {
    width: "min(80%, 7rem)",
    height: "0.5rem",
    marginBlock: "0.25rem",
  },
});

/** Grid of the profile stat composition (design.md, "Composición Stat perfil"). */
export function ProfileKpiGroup({
  children,
  compact,
  integrated,
}: {
  readonly integrated?: boolean;
  readonly children: ReactNode;
  readonly compact?: boolean;
}) {
  return (
    <StatGroup
      className={[
        styles.group,
        (compact || integrated) && styles.compactGroup,
        integrated && styles.integratedGroup,
      ]}
    >
      {children}
    </StatGroup>
  );
}

/** Profile tile: muted icon without an island, value and an optional hint with context. */
export function ProfileKpiStat({
  compact,
  integrated,
  emptyLabel,
  hint,
  icon: Glyph,
  loading = false,
  adaptToWidth = false,
  label,
  metric,
  value,
}: {
  readonly integrated?: boolean;
  readonly compact?: boolean;
  readonly emptyLabel: string;
  readonly hint: ReactNode;
  readonly icon: Icon;
  readonly loading?: boolean;
  readonly adaptToWidth?: boolean;
  readonly label: string;
  readonly metric?: string;
  readonly value: string | null;
}) {
  return (
    <Stat
      className={[
        styles.panel,
        (adaptToWidth || compact || integrated) && styles.responsive,
        compact && styles.compactPanel,
        integrated && styles.integratedPanel,
      ]}
    >
      <div
        {...applyStyles(
          styles.stack,
          compact && styles.compactStack,
          integrated && styles.integratedStack,
        )}
      >
        <span
          aria-hidden
          {...applyStyles(
            styles.iconCell,
            compact && styles.compactCell,
            integrated && styles.integratedCell,
          )}
        >
          <Glyph
            aria-hidden
            size={KPI_ICON_SIZE}
            {...applyStyles(
              styles.icon,
              compact && styles.compactIcon,
              integrated && styles.integratedIcon,
            )}
          />
        </span>
        <div
          {...applyStyles(
            styles.textCol,
            compact && styles.compactText,
            integrated && styles.integratedText,
          )}
        >
          <StatLabel
            className={[compact && styles.compactLabel, integrated && styles.integratedLabel]}
          >
            {label}
          </StatLabel>
          {loading ? (
            <>
              <Skeleton className={styles.skeletonValue} />
              <Skeleton className={styles.skeletonHint} />
            </>
          ) : (
            <>
              <MetricStatValue
                className={[
                  styles.value,
                  integrated && (value === null ? styles.integratedEmpty : styles.integratedValue),
                  compact && value !== null && styles.compactValue,
                  compact && value !== null && value.length > 5 && styles.longValue,
                ]}
                emptyLabel={emptyLabel}
                metric={metric}
                size="default"
                value={value}
              />
              {hint}
            </>
          )}
        </div>
      </div>
    </Stat>
  );
}
