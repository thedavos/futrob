import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Progress, ProgressIndicator, ProgressTrack, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";

const compact = "@container (max-width: 35rem)";
const styles = stylex.create({
  root: { containerType: "inline-size", minWidth: 0, width: "100%" },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.625rem",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    paddingTop: "0.75rem",
  },
  stacked: { flexDirection: { default: "row", [compact]: "column" }, alignItems: "center" },
  info: {
    display: "grid",
    gap: "0.375rem",
    fontVariantNumeric: "tabular-nums",
    color: colors.mutedForeground,
    flex: "1 1 6rem",
    maxWidth: "14rem",
    minWidth: 0,
    overflowWrap: "anywhere",
  },
  range: {
    flex: { default: "1 1 8rem", [compact]: "none" },
    textAlign: { default: "left", [compact]: "center" },
    width: "100%",
  },
  track: { height: "0.25rem", backgroundColor: colors.border },
  segments: { display: "flex", gap: "0.1875rem" },
  segment: {
    height: "0.25rem",
    flexGrow: 1,
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.border,
  },
  filled: { backgroundColor: colors.primary },
});

export function PaginationFooter({
  children,
  summary,
  progress,
  numbered = false,
  busy,
}: {
  readonly children: ReactNode;
  readonly summary: string;
  readonly progress?: { readonly value: number; readonly total: number };
  readonly numbered?: boolean;
  readonly busy?: boolean;
}) {
  return (
    <div {...applyStyles(styles.root)}>
      <div {...applyStyles(styles.row, numbered && styles.stacked)} aria-busy={busy || undefined}>
        <div {...applyStyles(typography.caption, styles.info, numbered && styles.range)}>
          <span aria-live="polite" aria-atomic="true">
            {summary}
          </span>
          {progress && progress.total > 0 ? (
            numbered && progress.total <= 12 ? (
              <div {...applyStyles(styles.segments)} aria-hidden>
                {Array.from({ length: progress.total }, (_, i) => (
                  <span
                    key={i}
                    {...applyStyles(styles.segment, i < progress.value && styles.filled)}
                  />
                ))}
              </div>
            ) : (
              <Progress
                aria-label={summary}
                value={Math.min(progress.value, progress.total)}
                max={progress.total}
              >
                <ProgressTrack className={styles.track}>
                  <ProgressIndicator />
                </ProgressTrack>
              </Progress>
            )
          ) : null}
        </div>
        {children}
      </div>
    </div>
  );
}
