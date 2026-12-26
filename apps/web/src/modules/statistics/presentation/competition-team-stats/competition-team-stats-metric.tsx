import { applyStyles, vis } from "@futrob/ui";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  isCountCell,
  teamStatsCell,
  type TeamStatsMetricColumn,
  type TeamStatsView,
  type TeamStatsRow,
} from "./competition-team-stats-model.ts";
import { styles } from "./competition-team-stats-table.styles.ts";
export const COLUMN_LABEL = {
  matchesPlayed: "player.metric.matches",
  minutes: "player.metric.minutes",
  goals: "player.metric.goals",
  assists: "player.metric.assists",
  shots: "player.metric.shots",
  passesMade: "player.metric.passesMade",
  passAttempts: "player.metric.passAttempts",
  tacklesMade: "player.metric.tacklesMade",
  tackleAttempts: "player.metric.tackleAttempts",
  saves: "player.metric.saves",
  yellowCards: "player.metric.yellowCards",
  redCards: "player.metric.redCards",
  mvpAwards: "competition.teamStats.column.mvpAwards",
  rating: "competition.teamStats.column.rating",
} as const satisfies Record<TeamStatsMetricColumn, ParameterlessMessageKey>;

export type TeamStatsFormats = {
  readonly count: Intl.NumberFormat;
  readonly rate: Intl.NumberFormat;
};

/** «6 partidos · 540 min», or only the matches when nobody measures minutes. */
export function teamRecord(team: TeamStatsRow, formats: TeamStatsFormats, t: Translator): string {
  const minutes = teamStatsCell(team, "totals", "minutes");
  if (minutes.value === null)
    return t("player.competitionStats.matches", { count: team.matchesPlayed });
  const record = t("competition.teamStats.record", {
    matches: team.matchesPlayed,
    minutes: formats.count.format(minutes.value),
  });
  return minutes.partial ? `${record}*` : record;
}

export function MetricCell({
  column,
  formats,
  t,
  team,
  view,
}: {
  readonly column: TeamStatsMetricColumn;
  readonly formats: TeamStatsFormats;
  readonly t: Translator;
  readonly team: TeamStatsRow;
  readonly view: TeamStatsView;
}) {
  const cell = teamStatsCell(team, view, column);
  if (cell.value === null) {
    return (
      <>
        <span aria-hidden {...applyStyles(styles.muted)}>
          —
        </span>
        <span {...applyStyles(vis.srOnly)}>{t("competition.teamStats.unavailable")}</span>
      </>
    );
  }
  const format = isCountCell(view, column) ? formats.count : formats.rate;
  return (
    <>
      {format.format(cell.value)}
      {cell.partial ? (
        <>
          <span aria-hidden {...applyStyles(styles.partialMark)}>
            *
          </span>
          <span
            {...applyStyles(vis.srOnly)}
          >{`, ${t("competition.teamStats.partial.marker")}`}</span>
        </>
      ) : null}
    </>
  );
}
