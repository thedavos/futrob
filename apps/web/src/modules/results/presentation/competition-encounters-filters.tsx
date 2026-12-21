"use client";

import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import { useState, type RefObject } from "react";
import {
  CalendarBlankIcon,
  ClockCountdownIcon,
  FunnelSimpleIcon,
  SealCheckIcon,
  ShieldIcon,
  StackIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Caption,
  ChoiceGroup,
  ChoiceGroupItem,
  PageHeaderTitle,
  Progress,
  ProgressTrack,
  ProgressLabel,
  ProgressValue,
  ProgressIndicator,
  Stat,
  StatLabel,
  StatValue,
  typography,
  Field,
  FieldLabel,
  vis,
} from "@futrob/ui";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";

import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import { encounterRoundLabel } from "./competition-encounters-labels.ts";
import {
  hasEncounterFilters,
  roundsSpanStages,
  type CompetitionEncountersFilters,
  type EncounterRoundOption,
  type EncounterStatusCounts,
  type EncounterStatusFilter,
  type EncounterTeamOption,
} from "./competition-encounters-model.ts";
import { styles } from "./competition-encounters-page.styles.ts";

import { calendarStyles as calendar } from "./player-match-calendar.styles.ts";

const ALL = "all";
const icons = {
  all: StackIcon,
  scheduled: CalendarBlankIcon,
  official: SealCheckIcon,
  awaiting_result: ClockCountdownIcon,
};
const tones = {
  all: undefined,
  scheduled: undefined,
  official: styles.done,
  awaiting_result: styles.attention,
};

export function EncounterFiltersToolbar({
  counts,
  filteredCount,
  filters,
  onFiltersChange,
  onReset,
  player,
  roundCount,
  rounds,
  statusGroupRef,
  t,
  teams,
  competitionName,
  total,
}: {
  readonly player: boolean;
  readonly counts: EncounterStatusCounts;
  readonly filteredCount: number;
  readonly filters: CompetitionEncountersFilters;
  readonly onFiltersChange: (next: CompetitionEncountersFilters) => void;
  readonly onReset: () => void;
  readonly roundCount: number;
  readonly rounds: readonly EncounterRoundOption[];
  readonly statusGroupRef: RefObject<HTMLDivElement | null>;
  readonly t: Translator;
  readonly teams: readonly EncounterTeamOption[];
  readonly competitionName: string;
  readonly total: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const statusOptions: readonly {
    readonly value: EncounterStatusFilter;
    readonly label: string;
    readonly count: number;
  }[] = [
    { value: "all", label: t("encounters.list.filters.status.all"), count: counts.all },
    {
      value: "awaiting_result",
      label: t("encounters.list.filters.status.awaiting_result"),
      count: counts.awaiting_result,
    },
    {
      value: "official",
      label: t("encounters.list.filters.status.official"),
      count: counts.official,
    },
    {
      value: "scheduled",
      label: t("encounters.list.filters.status.scheduled"),
      count: counts.scheduled,
    },
  ];

  const showRoundSelect = rounds.length > 1;
  const showTeamSelect = teams.length > 2;
  const hasSelectors = showRoundSelect || showTeamSelect;
  const showFilterRow = player ? hasSelectors || hasEncounterFilters(filters) : expanded;
  const showTags = !player && !expanded && (filters.teamId !== null || filters.roundKey !== null);
  const percent = counts.all ? Math.round((counts.official * 100) / counts.all) : 0;

  const roundItems = [
    { value: ALL, label: t("encounters.list.filters.allRounds") },
    ...rounds.map((round) => ({
      value: round.key,
      label: encounterRoundLabel(round, roundsSpanStages(rounds), t),
    })),
  ];

  const teamItems = [
    { value: ALL, label: t("encounters.list.filters.allTeams") },
    ...teams.map((team) => ({ value: team.teamId, label: team.name })),
  ];

  const activeRound = roundItems.find((item) => item.value === filters.roundKey)?.label;
  const activeTeam = teamItems.find((item) => item.value === filters.teamId)?.label;
  return (
    <div {...applyStyles(styles.controls, player && calendar.controls)}>
      {!player && (
        <>
          <header {...applyStyles(styles.header)}>
            <ShellPitch {...applyStyles(styles.pitch)} />
            <div {...applyStyles(styles.headings)}>
              <PageHeaderTitle className={styles.title}>
                {t("pages.competition.encounters.title")}
              </PageHeaderTitle>
              <Caption as="p">
                {competitionName} ·{" "}
                {t("encounters.manage.summary", { count: total, rounds: rounds.length })}
              </Caption>
            </div>
            {hasSelectors && (
              <Button
                dense
                variant="outline"
                aria-label={t("encounters.manage.filters")}
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                <FunnelSimpleIcon aria-hidden />
                <span {...applyStyles(styles.desktop)}>{t("encounters.manage.filters")}</span>
              </Button>
            )}
          </header>
          {showTags && (
            <div {...applyStyles(styles.tags)}>
              {activeRound && (
                <Button
                  dense
                  variant="secondary"
                  className={styles.tag}
                  aria-label={t("filters.remove", { filter: activeRound })}
                  onClick={() => onFiltersChange({ ...filters, roundKey: null })}
                >
                  {activeRound} <XIcon aria-hidden />
                </Button>
              )}
              {activeTeam && (
                <Button
                  dense
                  variant="secondary"
                  className={styles.tag}
                  aria-label={t("filters.remove", { filter: activeTeam })}
                  onClick={() => onFiltersChange({ ...filters, teamId: null })}
                >
                  {activeTeam} <XIcon aria-hidden />
                </Button>
              )}
              <Button dense variant="ghost" onClick={onReset}>
                {t("encounters.list.filters.reset")}
              </Button>
            </div>
          )}
        </>
      )}
      <div {...applyStyles(player && styles.toolbar, player && calendar.toolbar)}>
        <div ref={statusGroupRef} {...applyStyles(player && calendar.scroller)}>
          <ChoiceGroup<EncounterStatusFilter>
            aria-label={t("encounters.list.filters.status.label")}
            className={player ? [styles.statusGroup, calendar.tabs] : styles.metrics}
            onValueChange={(value) => {
              if (
                value === "all" ||
                value === "scheduled" ||
                value === "awaiting_result" ||
                value === "official"
              ) {
                onFiltersChange({ ...filters, status: value });
              }
            }}
            value={filters.status}
          >
            {statusOptions.map((option) => {
              const active = filters.status === option.value;
              const Icon = icons[option.value];
              return (
                <ChoiceGroupItem
                  appearance={player ? "pill" : "tile"}
                  className={player ? [styles.statusPill, calendar.pill] : styles.metric}
                  dense
                  key={option.value}
                  value={option.value}
                >
                  {player ? (
                    <>
                      <span>{option.label}</span>
                      <span
                        {...applyStyles(styles.statusCount, active && styles.statusCountActive)}
                      >
                        {option.count}
                      </span>
                    </>
                  ) : (
                    <Stat className={styles.stat}>
                      <StatLabel className={[styles.metricLabel, active && styles.selected]}>
                        {option.label}
                        <Icon
                          aria-hidden
                          size={16}
                          {...applyStyles(styles.metricIcon, !active && tones[option.value])}
                        />
                      </StatLabel>
                      <StatValue size="compact" className={styles.value}>
                        {option.count}
                      </StatValue>
                    </Stat>
                  )}
                </ChoiceGroupItem>
              );
            })}
          </ChoiceGroup>
        </div>
      </div>
      {!player && (
        <>
          <Progress max={100} value={percent} className={styles.progress}>
            <ProgressLabel className={typography.caption}>
              {t("encounters.manage.progress", { count: counts.official, total: counts.all })}
            </ProgressLabel>
            <ProgressValue className={typography.label}>{() => `${percent} %`}</ProgressValue>
            <ProgressTrack className={styles.track}>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
          <span role="status" {...applyStyles(vis.srOnly)}>
            {t("encounters.list.summary", { count: filteredCount, rounds: roundCount })}
          </span>
        </>
      )}

      {showFilterRow ? (
        <div
          aria-label={t("encounters.list.filters.label")}
          role="group"
          {...applyStyles(styles.filters, player && calendar.fields)}
        >
          {showRoundSelect ? (
            <div {...applyStyles(styles.filterField, player && calendar.field)}>
              <Field>
                <FieldLabel
                  className={player ? vis.srOnly : undefined}
                  htmlFor="encounters-round-filter"
                >
                  {t("encounters.list.filters.round")}
                </FieldLabel>
                <OptionSelect
                  items={roundItems}
                  onValueChange={(value) =>
                    onFiltersChange({
                      ...filters,
                      roundKey: !value || value === ALL ? null : String(value),
                    })
                  }
                  value={filters.roundKey ?? ALL}

                  dense={!player}
                  className={[styles.filterTrigger, player && calendar.trigger]}
                  id="encounters-round-filter"
                  icon={
                    player && (
                      <CalendarBlankIcon
                        aria-hidden
                        size={16}
                        {...applyStyles(calendar.filterIcon)}
                      />
                    )
                  }
                />
              </Field>
            </div>
          ) : null}

          {showTeamSelect ? (
            <div {...applyStyles(styles.filterField, player && calendar.field)}>
              <Field>
                <FieldLabel
                  className={player ? vis.srOnly : undefined}
                  htmlFor="encounters-team-filter"
                >
                  {t("encounters.list.filters.team")}
                </FieldLabel>
                <OptionSelect
                  items={teamItems}
                  onValueChange={(value) =>
                    onFiltersChange({
                      ...filters,
                      teamId: !value || value === ALL ? null : String(value),
                    })
                  }
                  value={filters.teamId ?? ALL}

                  dense={!player}
                  className={[styles.filterTrigger, player && calendar.trigger]}
                  id="encounters-team-filter"
                  teamOptions
                  allTeamsValue={ALL}
                  icon={
                    player && (
                      <ShieldIcon aria-hidden size={16} {...applyStyles(calendar.filterIcon)} />
                    )
                  }
                />
              </Field>
            </div>
          ) : null}

          {hasEncounterFilters(filters) ? (
            <Button dense={!player} onClick={onReset} variant="ghost">
              {t("encounters.list.filters.reset")}
            </Button>
          ) : null}

          {player && (
            <Caption as="p" className={vis.srOnly} role="status">
              {t("encounters.list.summary", { count: filteredCount, rounds: roundCount })}
            </Caption>
          )}
        </div>
      ) : null}
    </div>
  );
}
