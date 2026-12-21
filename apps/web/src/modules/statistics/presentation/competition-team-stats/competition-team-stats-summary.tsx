import type { TeamCompetitionStatsDto } from "@futrob/api-contracts";
import { HandshakeIcon, SoccerBallIcon, StarIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Stat, StatLabel, StatValue, StatHint, type Icon } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import {
  teamStatsLeader,
  isCountCell,
  type TeamStatsMetricColumn,
  type TeamStatsView,
} from "./competition-team-stats-model.ts";
import type { TeamStatsFormats } from "./competition-team-stats-metric.tsx";
import type { TeamNamesState } from "./competition-team-stats-state.ts";

const styles = stylex.create({
  band: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: "repeat(3,minmax(0,1fr))",
    overflow: "hidden",
    backgroundColor: colors.surface,
    borderRadius: "var(--corner-xl)",
    borderColor: colors.border,
    borderWidth: 1,
    borderStyle: "solid",
    paddingBlock: { default: "1rem", "@container (width < 36rem)": "0.75rem" },
  },
  pitch: {
    position: "absolute",
    right: "-4rem",
    top: "50%",
    width: "15rem",
    transform: "translateY(-50%) rotate(-18deg)",
    opacity: 0.55,
    color: colors.primary,
    pointerEvents: "none",
  },
  item: {
    position: "relative",
    display: "flex",
    flexDirection: { default: "row", "@container (width < 36rem)": "column" },
    alignItems: { default: "center", "@container (width < 36rem)": "start" },
    gap: { default: "0.75rem", "@container (width < 36rem)": "0.375rem" },
    paddingInline: "clamp(0.375rem,2cqi,1.125rem)",
    borderInlineStartColor: colors.border,
    borderInlineStartStyle: "solid",
    borderInlineStartWidth: { default: 1, ":first-of-type": 0 },
    minWidth: 0,
  },
  icon: {
    color: colors.mutedForeground,
    flexShrink: 0,
    width: { default: "1.625rem", "@container (width < 36rem)": "1.125rem" },
    height: "auto",
  },
  label: {
    letterSpacing: "normal",
    minHeight: { default: 0, "@container (width < 20rem)": "2rem" },
  },
  info: { minWidth: 0, maxWidth: "100%" },
  hint: {
    color: colors.foreground,
    display: "block",
    width: "100%",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  value: { fontSize: "clamp(1.25rem, 5cqi, 1.75rem)", lineHeight: 1.1 },
});
export function CompetitionTeamStatsSummary({
  formats,
  names,
  t,
  teams,
  view,
}: {
  readonly formats: TeamStatsFormats;
  readonly names: TeamNamesState;
  readonly t: Translator;
  readonly teams: readonly TeamCompetitionStatsDto[];
  readonly view: TeamStatsView;
}) {
  const leaderTile = (column: TeamStatsMetricColumn, label: string, Glyph: Icon) => {
    const leader = teamStatsLeader(teams, view, column);
    const format = isCountCell(view, column) ? formats.count : formats.rate;
    const id = leader?.teamIds[0];
    const hint =
      leader && leader.teamIds.length > 1
        ? t("competition.teamStats.teams", { count: leader.teamIds.length })
        : id && names.kind === "ready"
          ? names.names[id]
          : undefined;
    return (
      <div {...applyStyles(styles.item)}>
        <Glyph aria-hidden {...applyStyles(styles.icon)} />
        <Stat className={styles.info}>
          <StatLabel className={styles.label}>{label}</StatLabel>
          <StatValue
            className={styles.value}
            aria-label={leader ? undefined : t("competition.teamStats.unavailable")}
          >
            {leader ? format.format(leader.value) : "—"}
            {leader?.partial ? "*" : null}
          </StatValue>
          {hint ? (
            <StatHint className={styles.hint} title={hint}>
              {hint}
            </StatHint>
          ) : null}
        </Stat>
      </div>
    );
  };
  return (
    <section aria-label={t("competition.teamStats.summary.label")} {...applyStyles(styles.band)}>
      <ShellPitch {...applyStyles(styles.pitch)} />
      {leaderTile("goals", t("competition.teamStats.summary.goals"), SoccerBallIcon)}
      {leaderTile("assists", t("competition.teamStats.summary.assists"), HandshakeIcon)}
      {leaderTile("rating", t("competition.teamStats.summary.rating"), StarIcon)}
    </section>
  );
}
