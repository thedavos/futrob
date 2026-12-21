import * as stylex from "@stylexjs/stylex";
import { ArrowDownIcon, CheckCircleIcon, CircleNotchIcon } from "@phosphor-icons/react";
import { applyStyles, Button, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { PaginationFooter } from "./pagination-footer.tsx";

const spin = stylex.keyframes({ to: { transform: "rotate(360deg)" } });
const styles = stylex.create({
  action: {
    backgroundColor: {
      default: colors.accent,
      ":hover": "color-mix(in oklab,var(--primary) 18%,var(--surface))",
    },
    color: colors.primary,
    borderColor: "color-mix(in oklab,var(--primary) 28%,var(--border))",
    paddingInline: "0.75rem",
  },
  subtle: { color: colors.primary, paddingInline: "0.5rem" },
  done: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.375rem",
    color: colors.mutedForeground,
  },
  check: { color: colors.primary },
  spinner: {
    animationName: { default: spin, [media.reduceMotion]: "none" },
    animationDuration: "1s",
    animationIterationCount: "infinite",
    animationTimingFunction: "linear",
  },
});

export function LoadMore({
  label,
  summary,
  loadingLabel,
  onLoad,
  loading = false,
  finished = false,
  progress,
  subtle = false,
}: {
  readonly label: string;
  readonly summary: string;
  readonly loadingLabel?: string;
  readonly onLoad: () => void;
  readonly loading?: boolean;
  readonly finished?: boolean;
  readonly progress?: { readonly value: number; readonly total: number };
  readonly subtle?: boolean;
}) {
  const { t } = useI18n();
  return (
    <PaginationFooter summary={summary} progress={progress} busy={loading}>
      {finished ? (
        <span role="status" {...applyStyles(typography.caption, styles.done)}>
          <CheckCircleIcon aria-hidden size={16} {...applyStyles(styles.check)} />
          {t("pagination.end")}
        </span>
      ) : (
        <Button
          dense
          type="button"
          variant={subtle ? "ghost" : "outline"}
          className={subtle ? styles.subtle : styles.action}
          aria-busy={loading || undefined}
          disabled={loading}
          onClick={onLoad}
        >
          {loading ? (
            <>
              <CircleNotchIcon size={16} aria-hidden {...applyStyles(styles.spinner)} />
              {loadingLabel ?? t("pagination.loading")}
            </>
          ) : (
            <>
              {label}
              <ArrowDownIcon size={16} aria-hidden />
            </>
          )}
        </Button>
      )}
    </PaginationFooter>
  );
}
