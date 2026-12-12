import * as stylex from "@stylexjs/stylex";
import { applyStyles, Badge, vis } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { outcomeLabel, outcomeShortLabel } from "./player-profile-copy.ts";
import type { MatchOutcome } from "./player-profile-model.ts";

const styles = stylex.create({
  formRow: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    gap: "0.375rem",
  },
  compact: { minWidth: "1.75rem", minHeight: "1.75rem", paddingInline: "0.25rem" },
  formBadge: {
    minWidth: {
      default: "2.25rem",
      [media.maxSm]: "2.75rem",
    },
    minHeight: {
      default: "2.25rem",
      [media.maxSm]: "2.75rem",
    },
    justifyContent: "center",
    borderRadius: "var(--corner-md)",
    fontVariantNumeric: "tabular-nums",
  },
});

export function PlayerFormBadges({
  compact = false,
  recent,
  t,
}: {
  readonly compact?: boolean;
  readonly recent: readonly MatchOutcome[];
  readonly t: Translator;
}) {
  return (
    <div {...applyStyles(styles.formRow)}>
      {recent.map((outcome, index) => (
        <Badge
          key={`${outcome}-${index}`}
          {...applyStyles(styles.formBadge, compact && styles.compact)}
          variant={formBadgeVariant(outcome)}
        >
          <span aria-hidden>{outcomeShortLabel(outcome, t)}</span>
          <span {...applyStyles(vis.srOnly)}>{outcomeLabel(outcome, t)}</span>
        </Badge>
      ))}
    </div>
  );
}

function formBadgeVariant(
  outcome: MatchOutcome,
): "primary" | "warning" | "destructive" | "outline" {
  switch (outcome) {
    case "win":
      return "primary";
    case "draw":
      return "warning";
    case "loss":
      return "destructive";
    case "unknown":
      return "outline";
    default: {
      const _exhaustive: never = outcome;
      return _exhaustive;
    }
  }
}
