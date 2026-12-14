import * as stylex from "@stylexjs/stylex";
import { applyStyles, vis } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";

const styles = stylex.create({
  form: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
    verticalAlign: "middle",
  },
  formNarrow: {
    display: { default: "flex", [media.sm]: "none" },
    marginTop: "0.375rem",
  },
  formSlot: {
    display: "inline-grid",
    placeItems: "center",
    width: "1.375rem",
    height: "1.375rem",
  },
  formResult: {
    borderRadius: "0.3125rem",
    borderWidth: 1,
    borderStyle: "solid",
    fontSize: "0.6875rem",
    lineHeight: 1,
    fontWeight: "var(--font-weight-bold)",
  },
  formCompact: {
    width: "1.1875rem",
    height: "1.1875rem",
  },
  formWin: {
    backgroundColor: colors.approvedSubtle,
    borderColor: "color-mix(in oklab, var(--success) 32%, transparent)",
    color: colors.success,
  },
  formDraw: {
    backgroundColor: "color-mix(in oklab, var(--warning) 14%, transparent)",
    borderColor: "color-mix(in oklab, var(--warning) 32%, transparent)",
    color: colors.warning,
  },
  formLoss: {
    backgroundColor: "color-mix(in oklab, var(--danger) 14%, transparent)",
    borderColor: "color-mix(in oklab, var(--danger) 32%, transparent)",
    color: colors.danger,
  },
  formLatest: {
    borderColor: "currentColor",
  },
  formDot: {
    width: "0.25rem",
    height: "0.25rem",
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.mutedForeground,
    opacity: 0.6,
  },
  formEmpty: {
    color: colors.mutedForeground,
  },
});

const FORM_SLOTS = 5;

type FormOutcome = "win" | "draw" | "loss";

const FORM_STYLE = {
  win: styles.formWin,
  draw: styles.formDraw,
  loss: styles.formLoss,
} as const satisfies Record<FormOutcome, (typeof styles)[keyof typeof styles]>;

export function PortalFormStrip({
  compact = false,
  form,
  narrow = false,
  t,
}: {
  readonly compact?: boolean;
  readonly form: readonly FormOutcome[];
  readonly narrow?: boolean;
  readonly t: Translator;
}) {
  if (!form.length) {
    return (
      <>
        <span {...applyStyles(narrow && styles.formNarrow, vis.srOnly)}>
          {t("portal.standings.formUnavailable")}
        </span>
        {!narrow ? (
          <span aria-hidden="true" {...applyStyles(styles.formEmpty)}>
            —
          </span>
        ) : null}
      </>
    );
  }

  const visible = form.slice(-FORM_SLOTS);
  const slot = applyStyles(styles.formSlot, compact && styles.formCompact);
  return (
    <span {...applyStyles(styles.form, narrow && styles.formNarrow)}>
      <span {...applyStyles(vis.srOnly)}>
        {t("standings.col.form.full")}:{" "}
        {visible.map((result) => t(`standings.form.${result}`)).join(", ")}
      </span>
      {Array.from({ length: FORM_SLOTS - visible.length }, (_, index) => (
        <span key={`gap-${index}`} aria-hidden="true" {...slot}>
          <span {...applyStyles(styles.formDot)} />
        </span>
      ))}
      {visible.map((result, index) => (
        <span
          key={index}
          aria-hidden="true"
          {...applyStyles(
            styles.formSlot,
            compact && styles.formCompact,
            styles.formResult,
            FORM_STYLE[result],
            index === visible.length - 1 && styles.formLatest,
          )}
        >
          {t(`standings.form.${result}.short`)}
        </span>
      ))}
    </span>
  );
}
