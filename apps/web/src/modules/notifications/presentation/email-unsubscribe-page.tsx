import { useId } from "react";
import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  CaretDownIcon,
  CircleNotchIcon,
  InfoIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { UnsubscribeEmailResponse } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { applyStyles, Button, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import * as stylex from "@stylexjs/stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { StadiumPage } from "@/shared/presentation/stadium-page.tsx";
import { useUnsubscribeEmailMutation } from "./email-queries.ts";

const narrow = "@media (max-width: 24rem)";
const spin = stylex.keyframes({ to: { rotate: "360deg" } });
const styles = stylex.create({
  envelope: {
    width: { default: "11.125rem", [media.maxSm]: "9rem" },
    height: "auto",
    marginBottom: { default: "1rem", [media.maxSm]: "1.5rem", "@media (max-height: 28rem)": 0 },
    color: colors.primary,
  },
  invalid: { color: colors.warning },
  done: { color: colors.success },
  content: { width: "min(100%, 22.5rem)", display: "grid", gap: "1.25rem" },
  details: {
    textAlign: "start",
    borderBlockWidth: 1,
    borderBlockColor: colors.border,
    borderBlockStyle: "solid",
  },
  toggle: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    minHeight: "var(--control-height-touch)",
    listStyleType: "none",
    cursor: "pointer",
    color: { default: colors.foreground, ":hover": colors.primary },
    outlineColor: colors.ring,
  },
  icon: { color: colors.mutedForeground },
  caret: {
    marginInlineStart: "auto",
    rotate: { default: "0deg", [stylex.when.ancestor("[open]")]: "180deg" },
  },
  examples: {
    display: "grid",
    gap: "0.25rem",
    paddingTop: "0.625rem",
    paddingBottom: "0.875rem",
    margin: 0,
  },
  keep: { marginTop: "0.375rem" },
  explanation: { margin: 0, color: colors.mutedForeground, textWrap: "pretty" },
  error: {
    display: "flex",
    textAlign: "start",
    gap: "0.5rem",
    alignItems: "start",
    color: colors.danger,
  },
  warning: { flexShrink: 0, marginTop: "0.125rem" },
  actions: {
    display: "flex",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: "0.5rem",
    flexDirection: { default: "row", [narrow]: "column" },
  },
  spinner: {
    animationName: { default: spin, [media.reduceMotion]: "none" },
    animationDuration: "0.9s",
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
  },
});

type State = "confirm" | "done" | "invalid";
const marks = {
  confirm: "M131 88h14",
  done: "m131 88 5 5 9-10",
  invalid: "m133 83 10 10m0-10-10 10",
};

function Envelope({ state }: { readonly state: State }) {
  const id = useId();
  return (
    <svg
      {...applyStyles(
        styles.envelope,
        state === "done" && styles.done,
        state === "invalid" && styles.invalid,
      )}
      viewBox="0 0 178 119"
      fill="none"
      focusable="false"
    >
      <defs>
        <linearGradient id={id} x2=".3" y2="1">
          <stop stopColor="var(--border)" />
          <stop offset="1" stopColor="var(--sidebar)" />
        </linearGradient>
      </defs>
      <g transform="rotate(-8 90 64)" strokeLinejoin="round" strokeLinecap="round">
        <path d="M9 57h24M20 45h21M17 79h19" stroke="currentColor" strokeWidth="2" />
        <path
          d="M46 41 92 10q4-3 8 0l46 31v49q0 8-8 8H54q-8 0-8-8Z"
          fill="var(--sidebar)"
          stroke="var(--text-tertiary)"
          strokeWidth="1.5"
        />
        <rect x="60" y="22" width="72" height="65" rx="5" fill="currentColor" />
        <path d="M74 36h43M74 45h28" stroke="var(--background)" strokeWidth="4" />
        <g stroke="var(--muted-foreground)" strokeWidth="1.5" fill={`url(#${id})`}>
          <path d="m46 41 50 34 50-34v50q0 7-8 7H54q-8 0-8-8Z" />
          <path d="m48 95 42-31q6-5 12 0l42 31q-2 3-7 3H55q-5 0-7-3Z" />
        </g>
      </g>
      <circle
        cx="138"
        cy="88"
        r="18"
        fill="currentColor"
        stroke="var(--background)"
        strokeWidth="3"
      />
      <path
        d={marks[state]}
        stroke="var(--background)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EmailDetails() {
  const { t } = useI18n();
  return (
    <details {...applyStyles(styles.details, stylex.defaultMarker())}>
      <summary {...applyStyles(typography.label, styles.toggle)}>
        <InfoIcon aria-hidden size={16} {...applyStyles(styles.icon)} />
        {t("emailUnsubscribe.details")}
        <CaretDownIcon aria-hidden size={16} {...applyStyles(styles.icon, styles.caret)} />
      </summary>
      <dl {...applyStyles(styles.examples)}>
        <dt {...applyStyles(typography.label)}>{t("emailUnsubscribe.off")}</dt>
        <dd {...applyStyles(typography.body, styles.explanation)}>
          {t("emailUnsubscribe.offExamples")}
        </dd>
        <dt {...applyStyles(typography.label, styles.keep)}>{t("emailUnsubscribe.on")}</dt>
        <dd {...applyStyles(typography.body, styles.explanation)}>
          {t("emailUnsubscribe.onExamples")}
        </dd>
      </dl>
    </details>
  );
}

/** Email scanners open links. Only an explicit confirmation may change the preference. */
export function EmailUnsubscribePage({
  token,
  unsubscribe,
}: {
  readonly token: string | null;
  readonly unsubscribe?: (token: string) => Promise<UnsubscribeEmailResponse>;
}) {
  const { t } = useI18n();
  const mutation = useUnsubscribeEmailMutation(unsubscribe);
  const invalid =
    token === null ||
    (mutation.error instanceof FutrobApiError &&
      (mutation.error.status === 404 || mutation.error.status === 400));

  if (invalid || mutation.isSuccess) {
    return (
      <StadiumPage
        illustration={<Envelope state={invalid ? "invalid" : "done"} />}
        title={t(invalid ? "emailUnsubscribe.invalid" : "emailUnsubscribe.done")}
        description={t(invalid ? "emailUnsubscribe.invalidHint" : "emailUnsubscribe.restore")}
        messageRole={invalid ? "alert" : "status"}
      >
        <Button render={<Link to="/" />} role="link">
          {t("emailUnsubscribe.home")} <ArrowRightIcon aria-hidden size={17} />
        </Button>
      </StadiumPage>
    );
  }

  return (
    <StadiumPage
      illustration={<Envelope state="confirm" />}
      title={t("emailUnsubscribe.question")}
      description={t("emailUnsubscribe.description")}
    >
      <div {...applyStyles(styles.content)}>
        <EmailDetails />
        {mutation.isError ? (
          <p role="alert" {...applyStyles(typography.body, styles.error)}>
            <WarningCircleIcon aria-hidden size={17} {...applyStyles(styles.warning)} />
            {t("emailUnsubscribe.error")}
          </p>
        ) : null}
        <div {...applyStyles(styles.actions)}>
          <Button
            type="button"
            aria-busy={mutation.isPending}
            disabled={mutation.isPending}
            onClick={() => mutation.mutate(token)}
          >
            {mutation.isPending ? (
              <CircleNotchIcon aria-hidden size={17} {...applyStyles(styles.spinner)} />
            ) : mutation.isError ? (
              <ArrowClockwiseIcon aria-hidden size={17} />
            ) : null}
            {t(
              mutation.isPending
                ? "emailUnsubscribe.confirming"
                : mutation.isError
                  ? "common.retry"
                  : "emailUnsubscribe.confirm",
            )}
          </Button>
          <Button
            variant="ghost"
            render={<Link to="/" disabled={mutation.isPending} />}
            role="link"
            disabled={mutation.isPending}
          >
            {t("emailUnsubscribe.cancel")}
          </Button>
        </div>
      </div>
    </StadiumPage>
  );
}
