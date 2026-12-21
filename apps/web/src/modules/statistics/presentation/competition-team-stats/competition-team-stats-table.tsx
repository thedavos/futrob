import { dataRows } from "@/shared/presentation/data-view/data-rows.styles.ts";
import { Fragment, useId, useState } from "react";
import type { TeamCompetitionStatsDto } from "@futrob/api-contracts";
import {
  CaretDownIcon,
  CaretRightIcon,
  TargetIcon,
  ArrowRightIcon,
  ShieldIcon,
  CardsIcon,
  StarIcon,
} from "@phosphor-icons/react";
import { SortHeader } from "./competition-team-stats-sort.tsx";
import {
  applyStyles,
  typography,
  Caption,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@futrob/ui";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { styles } from "./competition-team-stats-table.styles.ts";
import { VIEW_LABEL } from "../stat-view-selector.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  activeStatsFacet,
  TEAM_STATS_FACETS,
  FACET_COLUMNS,
  teamStatsLeader,
  sortTeamStats,
  TEAM_STATS_METRIC_COLUMNS,
  teamStatsCell,
  type TeamStatsMetricColumn,
  type TeamStatsSort,
  type TeamStatsSortColumn,
  type TeamStatsView,
} from "./competition-team-stats-model.ts";
import type { TeamNamesState } from "./competition-team-stats-state.ts";

import {
  MetricCell,
  COLUMN_LABEL,
  type TeamStatsFormats,
} from "./competition-team-stats-metric.tsx";
const ICONS = {
  attack: TargetIcon,
  passing: ArrowRightIcon,
  defense: ShieldIcon,
  discipline: CardsIcon,
  awards: StarIcon,
};
export function CompetitionTeamStatsTable({
  compareText,
  formats,
  labelledBy,
  names,
  onSortChange,
  sort,
  t,
  teams,
  view,
}: {
  readonly compareText: (a: string, b: string) => number;
  readonly formats: TeamStatsFormats;
  readonly labelledBy: string;
  readonly names: TeamNamesState;
  readonly onSortChange: (sort: TeamStatsSort) => void;
  readonly sort: TeamStatsSort;
  readonly t: Translator;
  readonly teams: readonly TeamCompetitionStatsDto[];
  readonly view: TeamStatsView;
}) {
  const nameOf = (teamId: string) =>
    names.kind === "ready"
      ? (names.names[teamId] ?? t("competition.teamStats.teamName.unavailable"))
      : teamId;
  const rows = sortTeamStats(teams, view, sort, nameOf, compareText);

  const panelId = useId();
  const [expanded, setExpanded] = useState<string | null>(null);
  const facet = activeStatsFacet(sort);
  const columns: readonly TeamStatsMetricColumn[] = [
    "matchesPlayed",
    "minutes",
    ...FACET_COLUMNS[facet],
  ];
  const max = sort.column === "team" ? null : teamStatsLeader(teams, view, sort.column)?.value;
  const toggle = (column: TeamStatsSortColumn) =>
    onSortChange(
      sort.column === column
        ? { column, facet, direction: sort.direction === "desc" ? "asc" : "desc" }
        : { column, facet, direction: column === "team" ? "asc" : "desc" },
    );

  return (
    <>
      <div
        role="group"
        aria-label={t("competition.teamStats.facet")}
        {...applyStyles(styles.facets)}
      >
        {TEAM_STATS_FACETS.map((option) => {
          const Icon = ICONS[option];
          return (
            <button
              type="button"
              key={option}
              aria-pressed={facet === option}
              onClick={() => {
                if (facet !== option)
                  onSortChange({ column: FACET_COLUMNS[option][0], direction: "desc" });
              }}
              {...applyStyles(typography.label, styles.tab, facet === option && styles.current)}
            >
              <Icon aria-hidden size={16} {...applyStyles(styles.wide)} />
              {t(`competition.teamStats.${option}`)}
            </button>
          );
        })}
      </div>
      <Table
        aria-label={t("competition.teamStats.table.label", { view: t(VIEW_LABEL[view]) })}
        containerLabelledBy={labelledBy}
        dense
      >
        <TableHeader>
          <TableRow>
            <SortHeader
              active={sort}
              className={styles.teamCell}
              column="team"
              label={t("competition.teamStats.column.team")}
              onToggle={toggle}
              t={t}
            />
            {columns.map((column) => (
              <SortHeader
                active={sort}
                column={column}
                key={column}
                label={t(COLUMN_LABEL[column])}
                numeric
                onToggle={toggle}
                t={t}
              />
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((team) => {
            const open = expanded === team.teamId;
            const name = names.kind === "ready" ? names.names[team.teamId] : undefined;
            const Chevron = open ? CaretDownIcon : CaretRightIcon;
            const metric = (column: TeamStatsMetricColumn) => (
              <MetricCell column={column} formats={formats} t={t} team={team} view={view} />
            );
            return (
              <Fragment key={team.teamId}>
                <TableRow className={open ? dataRows.expanded : undefined}>
                  <th
                    scope="row"
                    aria-label={name}

                    {...applyStyles(styles.cell, styles.teamCell)}
                  >
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={open ? panelId : undefined}
                      aria-label={name}
                      onClick={() => setExpanded(open ? null : team.teamId)}
                      {...applyStyles(styles.identity)}
                    >
                      <Chevron
                        aria-hidden
                        size={12}
                        {...applyStyles(styles.chevron, open && dataRows.accent)}
                      />
                      {name ? (
                        <WorkspaceClubCrest name={name} imageUrl={null} className={styles.crest} />
                      ) : null}
                      <span {...applyStyles(styles.name)}>
                        <TeamName names={names} t={t} teamId={team.teamId} />
                        <Caption as="span" className={styles.narrow}>
                          {t("competition.teamStats.record", {
                            matches: team.matchesPlayed,
                            minutes: formats.count.format(team.minutes),
                          })}
                          {team.partial.minutes ? "*" : null}
                        </Caption>
                      </span>
                    </button>
                  </th>
                  {columns.map((column) => {
                    const active = sort.column === column;
                    const value = active ? teamStatsCell(team, view, column).value : null;
                    return (
                      <TableCell
                        key={column}
                        align="end"
                        className={[
                          styles.cell,
                          styles.figure,
                          (column === "minutes" || column === "matchesPlayed") && styles.common,
                          active && styles.sortActive,
                        ]}
                      >
                        {metric(column)}
                        {value !== null && max != null ? (
                          <span aria-hidden {...applyStyles(styles.track)}>
                            <span {...applyStyles(styles.bar(max > 0 ? value / max : 0))} />
                          </span>
                        ) : null}
                      </TableCell>
                    );
                  })}
                </TableRow>
                {open ? (
                  <TableRow className={dataRows.detail}>
                    <TableCell colSpan={columns.length + 1} className={styles.cell}>
                      <dl id={panelId} {...applyStyles(styles.detail)}>
                        {TEAM_STATS_METRIC_COLUMNS.map((column) => (
                          <div key={column} {...applyStyles(styles.datum)}>
                            <dt {...applyStyles(typography.caption, styles.muted)}>
                              {t(COLUMN_LABEL[column])}
                            </dt>
                            <dd>{metric(column)}</dd>
                          </div>
                        ))}
                      </dl>
                    </TableCell>
                  </TableRow>
                ) : null}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </>
  );
}

function TeamName({
  names,
  t,
  teamId,
}: {
  readonly names: TeamNamesState;
  readonly t: Translator;
  readonly teamId: string;
}) {
  if (names.kind === "loading") {
    return (
      <Skeleton
        aria-label={t("competition.teamStats.teamName.loading")}
        {...applyStyles(styles.nameSkeleton)}
      />
    );
  }
  const name = names.kind === "ready" ? names.names[teamId] : undefined;
  if (name !== undefined) return name;
  // Without a name the id is the only way to tell rows apart.
  return (
    <span {...applyStyles(styles.unnamed)}>
      <span {...applyStyles(styles.muted)}>{t("competition.teamStats.teamName.unavailable")}</span>
      <Caption as="span">{teamId}</Caption>
    </span>
  );
}
