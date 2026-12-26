import { useId } from "react";
import { Link } from "@tanstack/react-router";
import { CaretRightIcon, TrophyIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption, Card, CardContent } from "@futrob/ui";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { useMyAccessibleCompetitionsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { recordsManualPlayerStats } from "@/modules/competitions/presentation/competition-result-source.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { SectionHeading } from "@/shared/presentation/section-heading.tsx";

const styles = stylex.create({
  content: { display: "grid", gap: space.s2 },
  list: { margin: 0, padding: 0, listStyleType: "none" },
  row: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    minHeight: "var(--control-height-touch)",
    color: { default: colors.foreground, ":hover": colors.primary },
    textDecorationLine: "none",
    outlineColor: colors.primary,
    outlineOffset: 2,
  },
  name: { flexGrow: 1, minWidth: 0, fontWeight: 600, overflowWrap: "anywhere" },
  icon: { flexShrink: 0 },
});

/**
 * The way to the official figures of competitions with typed-in results. They stay reachable
 * after the competition ends and whatever EA has for the player.
 */
export function ManualCompetitionStats() {
  const { t } = useI18n();
  const titleId = useId();
  const competitions = useMyAccessibleCompetitionsQuery();
  const manual = (competitions.data?.competitions ?? []).filter(({ competition }) =>
    recordsManualPlayerStats(competition),
  );
  if (manual.length === 0) return null;
  return (
    <Card aria-labelledby={titleId} role="region">
      <CardContent className={styles.content}>
        <SectionHeading icon={TrophyIcon} id={titleId} title={t("player.manualStats.title")} />
        <Caption>{t("player.manualStats.description")}</Caption>
        <ul {...applyStyles(styles.list)}>
          {manual.map(({ competition }) => (
            <li key={competition.id}>
              <Link
                params={{ competitionId: competition.id }}
                to="/player/competitions/$competitionId/stats"
                {...applyStyles(styles.row)}
              >
                <span {...applyStyles(styles.name)}>{competition.name}</span>
                <Caption as="span">
                  {t(`player.home.competitions.status.${competition.status}`)}
                </Caption>
                <CaretRightIcon aria-hidden size={16} {...applyStyles(styles.icon)} />
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
