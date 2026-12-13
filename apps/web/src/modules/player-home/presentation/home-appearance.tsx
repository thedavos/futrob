import * as stylex from "@stylexjs/stylex";
import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import { applyStyles, Badge, Caption, Heading, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

const styles = stylex.create({
  player: { fontSize: "var(--text-2xl)" },
  name: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "0.75rem",
    overflowWrap: "anywhere",
  },
  stats: {
    display: "flex",
    alignItems: "baseline",
    minWidth: 0,
    fontVariantNumeric: "tabular-nums",
  },
  metric: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
    overflowWrap: "anywhere",
    display: "grid",
    gap: "0.375rem",
  },
  contribution: {
    paddingInlineStart: { default: "0.75rem", "@container (min-width: 28rem)": "2rem" },
    borderInlineStartWidth: 1,
    borderInlineStartStyle: "solid",
    borderInlineStartColor: colors.border,
  },
  rating: { flexGrow: 1.38, paddingInlineEnd: "0.5rem" },
  value: {
    fontWeight: 700,
    fontSize: { default: "2rem", "@container (min-width: 28rem)": "2.625rem" },
    lineHeight: 1.05,
    letterSpacing: "-0.035em",
  },
  highlight: {
    fontSize: { default: "2.5rem", "@container (min-width: 28rem)": "3.5rem" },
    color: colors.primary,
  },
});

export function HomeAppearance({
  appearance,
}: {
  readonly appearance: Extract<PlayerRecentProviderMatchDto, { kind: "played" }>["appearance"];
}) {
  const { t, locale } = useI18n();
  return (
    <>
      <div {...applyStyles(styles.name)}>
        <Heading as="h3" className={[typography.heading, styles.player]}>
          {appearance.displayName}
        </Heading>
        {appearance.isMvp === true ? (
          <Badge variant="warning">{t("player.matches.mvp")}</Badge>
        ) : null}
      </div>
      <div {...applyStyles(styles.stats)}>
        <div {...applyStyles(styles.metric, styles.rating)}>
          {appearance.rating === null ? (
            <Caption>{t("player.home.ratingMissing")}</Caption>
          ) : (
            <>
              <b {...applyStyles(styles.value, styles.highlight)}>
                {getNumberFormat(locale, {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                }).format(appearance.rating)}
              </b>
              <Caption>{t("player.metric.rating")}</Caption>
            </>
          )}
        </div>
        {appearance.goals !== null ? (
          <div {...applyStyles(styles.metric, styles.contribution)}>
            <b {...applyStyles(styles.value)}>{appearance.goals}</b>
            <Caption>{t("player.metric.goals")}</Caption>
          </div>
        ) : null}
        {appearance.assists !== null ? (
          <div {...applyStyles(styles.metric, styles.contribution)}>
            <b {...applyStyles(styles.value)}>{appearance.assists}</b>
            <Caption>{t("player.metric.assists")}</Caption>
          </div>
        ) : null}
      </div>
    </>
  );
}
