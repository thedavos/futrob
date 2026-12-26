import { useId, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button, PageHeaderTitle, typography, vis, applyStyles, Caption } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { ArrowsLeftRightIcon, ArrowLeftIcon, SealCheckIcon, StarIcon } from "@phosphor-icons/react";
import { TeamStatsComparison } from "./competition-team-stats-comparison.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  hasPartialTeamStats,
  latestTeamStatsUpdate,
  sortTeamStats,
  type TeamStatsSort,
  type TeamStatsView,
} from "./competition-team-stats-model.ts";
import type { CompetitionTeamStatsState, TeamNamesState } from "./competition-team-stats-state.ts";
import { CompetitionTeamStatsSummary } from "./competition-team-stats-summary.tsx";
import { CompetitionTeamStatsTable } from "./competition-team-stats-table.tsx";
import type { TeamStatsFormats } from "./competition-team-stats-metric.tsx";
import { DataSourceNotice } from "../data-source-notice.tsx";
import { StatViewSelector } from "../stat-view-selector.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

const styles = stylex.create({
  ready: {
    containerType: "inline-size",
    paddingTop: "0.5rem",
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
    minWidth: 0,
    width: "100%",
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "0.75rem",
  },
  title: { display: "flex", alignItems: "center", gap: "0.5rem", justifyContent: "space-between" },
  copy: {
    display: "grid",
    gap: "0.25rem",
    width: { default: "auto", "@container (width < 48rem)": "100%" },
  },
  meta: {
    display: "flex",
    alignItems: "center",
    gap: "0.375rem",
    flexWrap: "wrap",
    color: colors.mutedForeground,
  },
  seal: { color: colors.success },
  mode: {
    display: "inline-flex",
    gap: "0.75rem",
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "space-between",
    width: { default: "auto", "@container (width < 48rem)": "100%" },
  },
  mobile: { display: { default: "none", "@container (width < 48rem)": "inline-flex" } },
  desktop: { display: { default: "inline-flex", "@container (width < 48rem)": "none" } },
  legend: {
    display: "flex",
    gap: "0.5rem",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    color: colors.mutedForeground,
  },
  star: { color: colors.warning },
});

export type TableControls = {
  readonly view: TeamStatsView;
  readonly sort: TeamStatsSort;
  readonly onViewChange: (view: TeamStatsView) => void;
  readonly onSortChange: (sort: TeamStatsSort) => void;
};

export function StatsReady({
  compareText,
  controls,
  dateFormat,
  formats,
  names,
  state,
  t,
}: {
  readonly compareText: (a: string, b: string) => number;
  readonly controls: TableControls;
  readonly dateFormat: Intl.DateTimeFormat;
  readonly formats: TeamStatsFormats;
  readonly names: TeamNamesState;
  readonly state: Extract<CompetitionTeamStatsState, { kind: "ready" }>;
  readonly t: Translator;
}) {
  const titleId = useId();
  const [selected, setSelected] = useState<readonly [string, string] | null>(null);
  const { teams } = state;
  const updatedAt = latestTeamStatsUpdate(teams);
  const left = teams.find((team) => team.teamId === selected?.[0]);
  const right = teams.find((team) => team.teamId === selected?.[1]);
  const comparing = Boolean(left && right);
  const action = comparing ? t("competition.teamStats.back") : t("teamPerformance.compare");
  const ActionIcon = comparing ? ArrowLeftIcon : ArrowsLeftRightIcon;
  function switchMode() {
    if (comparing) {
      setSelected(null);
      return;
    }
    const [a, b] = sortTeamStats(
      teams,
      controls.view,
      controls.sort,
      (id) => (names.kind === "ready" ? (names.names[id] ?? id) : id),
      compareText,
    );
    if (a && b) setSelected([a.teamId, b.teamId]);
  }
  return (
    <main {...applyStyles(styles.ready)}>
      <header {...applyStyles(styles.header)}>
        <div {...applyStyles(styles.copy)}>
          <div {...applyStyles(styles.title)}>
            <PageHeaderTitle id={titleId}>{t("pages.competition.stats.title")}</PageHeaderTitle>
            {teams.length > 1 ? (
              <Button
                aria-label={action}
                title={action}
                variant="outline"
                size="icon"
                className={styles.mobile}
                onClick={switchMode}
              >
                <ActionIcon aria-hidden size={18} />
              </Button>
            ) : null}
          </div>
          <Caption as="p" className={styles.meta}>
            <SealCheckIcon aria-hidden size={15} {...applyStyles(styles.seal)} />
            {t("competition.teamStats.official")} ·{" "}
            {teams.length === 1
              ? t("competition.teamStats.oneTeam")
              : t("competition.teamStats.teams", { count: teams.length })}
            {updatedAt ? (
              <time
                dateTime={updatedAt}
                title={t("competition.teamStats.summary.updated", {
                  date: dateFormat.format(new Date(updatedAt)),
                })}
              >
                · {dateFormat.format(new Date(updatedAt))}
              </time>
            ) : null}
          </Caption>
        </div>
        <div {...applyStyles(styles.mode)}>
          <StatViewSelector onViewChange={controls.onViewChange} t={t} view={controls.view} />
          {teams.length > 1 ? (
            <Button variant="outline" dense className={styles.desktop} onClick={switchMode}>
              <ActionIcon aria-hidden size={16} />
              {action}
            </Button>
          ) : null}
        </div>
      </header>
      {state.refreshFailed ? (
        <RetryAlert
          message={t("competition.teamStats.refreshFailed")}
          retry={state.refreshFailed.retry}
          t={t}
          variant="warning"
        />
      ) : null}
      <DataSourceNotice
        manual={state.dataSource?.resultSource === "manual"}
        metrics={state.dataSource?.unavailableMetrics}
      />
      {names.kind === "error" ? (
        <RetryAlert
          message={t(
            names.reason === "denied"
              ? "competition.teamStats.teamName.denied"
              : "competition.teamStats.teamName.error",
          )}
          retry={names.retry}
          t={t}
        />
      ) : null}
      {names.kind === "ready" && names.refreshFailed ? (
        <RetryAlert
          message={t("competition.teamStats.teamName.refreshFailed")}
          retry={names.refreshFailed.retry}
          t={t}
          variant="warning"
        />
      ) : null}
      {left && right ? (
        <TeamStatsComparison
          left={left}
          right={right}
          onChange={setSelected}
          teams={teams}
          names={names}
          view={controls.view}
          t={t}
          formats={formats}
        />
      ) : (
        <>
          <CompetitionTeamStatsSummary
            formats={formats}
            names={names}
            t={t}
            teams={teams}
            view={controls.view}
          />
          <CompetitionTeamStatsTable
            compareText={compareText}
            formats={formats}
            labelledBy={titleId}
            names={names}
            onSortChange={controls.onSortChange}
            sort={controls.sort}
            t={t}
            teams={state.teams}
            view={controls.view}
          />
        </>
      )}
      <footer {...applyStyles(typography.caption, styles.legend)}>
        {hasPartialTeamStats(teams) ? (
          <span title={t("competition.teamStats.partial.description")}>
            <strong {...applyStyles(styles.star)}>*</strong>{" "}
            <span {...applyStyles(vis.srOnly)}>{t("competition.teamStats.partial.title")}</span>{" "}
            {t("competition.teamStats.shortPartial")}
          </span>
        ) : null}
        <span {...applyStyles(styles.meta)}>
          — <span>{t("competition.teamStats.unavailable")}</span>
        </span>
        <span {...applyStyles(styles.meta)}>
          <StarIcon aria-hidden size={13} />
          {t("competition.teamStats.column.rating")}
        </span>
      </footer>
    </main>
  );
}
