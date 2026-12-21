import {
  ArrowClockwiseIcon,
  type IconProps,
  CheckCircleIcon,
  CloudSlashIcon,
  SpinnerGapIcon,
  WifiSlashIcon,
} from "@phosphor-icons/react";
import { forwardRef } from "react";
import * as stylex from "@stylexjs/stylex";
import { Alert, AlertTitle, applyStyles, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { NoticeAction } from "../action-notice.tsx";
import { useI18n } from "../i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "../intl-formatters.ts";

const spin = stylex.keyframes({ to: { transform: "rotate(1turn)" } });
const styles = stylex.create({
  alert: {
    minWidth: 0,
    alignItems: "center",
    paddingBlock: "0.375rem",
    paddingInline: "0.625rem",
    columnGap: "0.5rem",
    backgroundColor: "color-mix(in oklab, var(--alert-accent) 6%, var(--background))",
    borderColor: "color-mix(in oklab, var(--alert-accent) 23%, var(--background))",
    backgroundImage: "none",
  },
  frame: { containerType: "inline-size", minWidth: 0 },
  row: {
    display: "flex",
    alignItems: "center",
    columnGap: "0.5rem",
  },
  text: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    minWidth: 0,
    flexGrow: 1,
    flexBasis: "9rem",
    columnGap: "0.625rem",
    rowGap: "0.125rem",
    flexDirection: { default: "column", "@container (min-width: 31rem)": "row" },
  },
  title: { fontSize: "var(--text-sm)", lineHeight: 1.35 },
  detail: { color: colors.mutedForeground },
  retry: { flexShrink: 0 },
  retryIcon: { display: "grid", placeItems: "center", width: "1.25rem" },
  retryLabel: { display: { default: "none", "@container (min-width: 17rem)": "inline" } },

  busy: {
    animationName: spin,
    animationDuration: "1.2s",
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
    animationPlayState: { default: "running", "@media (prefers-reduced-motion: reduce)": "paused" },
  },
});

const CheckingIcon = forwardRef<SVGSVGElement, IconProps>(function CheckingIcon(props, ref) {
  return <SpinnerGapIcon {...props} {...applyStyles(styles.busy)} ref={ref} />;
});
const appearances = {
  offline: { variant: "warning", icon: WifiSlashIcon, title: "connection.offline" },
  checking: { variant: "info", icon: CheckingIcon, title: "connection.checking" },
  restored: { variant: "primary", icon: CheckCircleIcon, title: "connection.restored" },
  unavailable: { variant: "warning", icon: CloudSlashIcon, title: "connection.unavailable" },
  failed: { variant: "warning", icon: CloudSlashIcon, title: "connection.failed" },
} as const;

export type ConnectionPhase = keyof typeof appearances;

export function ConnectionNotice({
  phase,
  updatedAt,
  retry,
  message,
}: {
  readonly phase: ConnectionPhase;
  readonly updatedAt?: number;
  readonly retry?: () => void;
  readonly message?: string;
}) {
  const { t, locale } = useI18n();
  const { variant, icon, title } = appearances[phase];
  const lastRead = updatedAt
    ? getDateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(updatedAt)
    : null;
  const detail =
    phase === "restored" || phase === "checking"
      ? null
      : lastRead
        ? t("connection.lastRead", { time: lastRead })
        : phase === "offline"
          ? t("connection.offlineHint")
          : null;
  return (
    <Alert
      className={styles.alert}
      icon={icon}
      role={phase === "failed" ? "alert" : "status"}
      variant={variant}
    >
      <div {...applyStyles(styles.frame)}>
        <div {...applyStyles(styles.row)}>
          <div {...applyStyles(styles.text)}>
            <AlertTitle className={styles.title}>{message ?? t(title)}</AlertTitle>
            {detail ? (
              <span {...applyStyles(typography.caption, styles.detail)}>{detail}</span>
            ) : null}
          </div>
          {retry ? (
            <div {...applyStyles(styles.retry)}>
              <NoticeAction aria-label={t("common.retry")} onClick={retry}>
                <span {...applyStyles(styles.retryIcon)}>
                  <ArrowClockwiseIcon size={16} aria-hidden />
                </span>
                <span {...applyStyles(styles.retryLabel)}>{t("common.retry")}</span>
              </NoticeAction>
            </div>
          ) : null}
        </div>
      </div>
    </Alert>
  );
}
