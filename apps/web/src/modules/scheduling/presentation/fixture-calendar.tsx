import { useNavigate, useRouterState } from "@tanstack/react-router";
import { memo, useMemo, useCallback, useDeferredValue, useRef, useState } from "react";
import { ClockIcon, SoccerBallIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  Tabs,
  TabsContent,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import type { CompetitionFixtureView } from "./competition-fixture-view.ts";
import { monthOf, zonedDateKey } from "@/shared/presentation/date-picker/calendar-dates.ts";
import {
  fixtureFocus,
  defaultFixtureDay,
  filterFixtureEntries,
  fixtureCalendarDays,
  fixtureCalendarEntries,
  fixtureCalendarRounds,
  fixtureCalendarTeams,
  fixtureRoundBoards,
  initialFixtureMonth,
  nextFixtureDate,
  NO_FIXTURE_FILTERS,
  validFixtureFilters,
  type FixtureCalendarFilters,
  type FixtureCalendarEntry,
} from "./fixture-calendar-model.ts";
import { FixtureCalendarAgenda } from "./fixture-calendar-agenda.tsx";
import { FixtureCalendarToolbar } from "./fixture-calendar-toolbar.tsx";
import { FixtureCalendarMonth } from "./fixture-calendar-month.tsx";
import { FixtureCalendarRounds } from "./fixture-calendar-rounds.tsx";
import { fixtureCalendarFormat, type FixtureCalendarScope } from "./fixture-calendar-parts.tsx";

import { styles } from "./fixture-calendar.styles.ts";
import {
  fixtureCalendarSearchSchema,
  type FixtureCalendarSearch,
} from "./fixture-calendar-search.ts";

export type FixtureCalendarViewKind = "agenda" | "month" | "rounds";

export function FixtureCalendar({
  initialView = "rounds",
  competitionName,
  now,
  refreshFailed,
  retry,
  view,
  ...scope
}: FixtureCalendarScope & {
  readonly view: CompetitionFixtureView;
  /** When the page was opened; marks today and the next date in the competition's zone. */
  readonly now: Date;
  readonly refreshFailed: boolean;
  readonly retry: () => void;
  readonly competitionName?: string;
  readonly initialView?: FixtureCalendarViewKind;
}) {
  const { locale, t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  const teamTrigger = useRef<HTMLButtonElement>(null);
  const locationSearch = useRouterState({ select: (state) => state.location.search });
  // A big league puts hundreds of Encounters in the Agenda or Rounds. The search lives in the
  // router store (useSyncExternalStore), which `startTransition` cannot defer, so the panel
  // reads a deferred copy: the controls answer at once, and the memoized panel re-renders
  // with the new filters, month or day once React is free.
  const shownSearch = useDeferredValue(locationSearch);
  const panelPending = shownSearch !== locationSearch;
  const selection = fixtureCalendarSearchSchema.parse(locationSearch);
  const shown = fixtureCalendarSearchSchema.parse(shownSearch);
  const navigate = useNavigate({ from: "/orgs/$orgId/competitions/$competitionId/fixture" });
  const changeSelection = useCallback(
    (patch: Partial<FixtureCalendarSearch>) => {
      void navigate({
        replace: true,
        resetScroll: false,
        search: (previous) => ({ ...previous, ...patch }),
      });
    },
    [navigate],
  );
  const activeView = selection.view ?? initialView;
  const teams = useMemo(() => fixtureCalendarTeams(view, locale), [view, locale]);
  const entries = useMemo(() => fixtureCalendarEntries(view), [view]);
  const rounds = useMemo(() => fixtureCalendarRounds(view), [view]);
  // The controls show the reader's latest choice; the panel and its count show `shown`.
  const filters = useMemo(
    () =>
      validFixtureFilters(
        { teamId: selection.team ?? null, roundId: selection.round ?? null },
        teams,
        rounds,
      ),
    [selection.team, selection.round, teams, rounds],
  );
  const shownFilters = validFixtureFilters(searchFilters(shown), teams, rounds);
  const shownFiltered = useMemo(
    () =>
      filterFixtureEntries(entries, { teamId: shownFilters.teamId, roundId: shownFilters.roundId }),
    [entries, shownFilters.teamId, shownFilters.roundId],
  );
  const shownDays = fixtureCalendarDays(shownFiltered).length;
  const slots = shownFiltered[0]?.encounter.officialMatchCount;
  const commonSlots =
    slots && shownFiltered.every((entry) => entry.encounter.officialMatchCount === slots)
      ? slots
      : null;

  // Keep the visible round when a team plays on a different date in that round.
  const changeFilters = useCallback(
    (next: FixtureCalendarFilters) => {
      const current = fixtureFocus(
        filterFixtureEntries(entries, filters),
        now,
        selection.day,
        selection.focusRound,
      );
      const target = fixtureFocus(
        filterFixtureEntries(entries, next),
        now,
        selection.day ?? current?.date,
        next.roundId ?? current?.roundId,
      );
      changeSelection({
        team: next.teamId ?? undefined,
        round: next.roundId ?? undefined,
        month: target ? monthOf(target.date) : undefined,
        day: target?.date,
        focusRound: target?.roundId,
      });
    },
    [changeSelection, entries, filters, now, selection.day, selection.focusRound],
  );
  const resetFilters = useCallback(() => {
    changeFilters(NO_FIXTURE_FILTERS);
    if (filterButton.current?.offsetWidth && !expanded) filterButton.current.focus();
    else teamTrigger.current?.focus();
  }, [changeFilters, expanded]);

  const views: FixtureCalendarViewKind[] = ["agenda", "rounds", "month"];
  const panel = (
    <FixtureCalendarPanel
      activeView={activeView}
      competitionId={scope.competitionId}
      day={shown.day}
      focusRound={shown.focusRound}
      competitionName={competitionName}
      commonSlots={commonSlots}
      month={shown.month}
      now={now}
      onChangeSelection={changeSelection}
      onResetFilters={resetFilters}
      organizationId={scope.organizationId}
      round={shownFilters.roundId}
      team={shownFilters.teamId}
      entries={entries}
      filtered={shownFiltered}
      view={view}
    />
  );

  return (
    <div {...applyStyles(styles.root)}>
      {refreshFailed ? (
        <RetryAlert message={t("fixture.refreshError")} retry={retry} t={t} />
      ) : null}
      <Tabs
        className={styles.tabs}
        onValueChange={(value) => {
          if (value === "agenda" || value === "month" || value === "rounds")
            changeSelection({ view: value });
        }}
        value={activeView}
        variant="pills"
      >
        <FixtureCalendarToolbar
          filters={filters}
          teams={teams}
          rounds={rounds}
          showStage={view.stages.length > 1}
          changeFilters={changeFilters}
          resetFilters={resetFilters}
          teamTrigger={teamTrigger}
          filterButton={filterButton}
          expanded={expanded}
          toggleFilters={() => setExpanded((value) => !value)}
        />
        {views.map((value) => (
          <TabsContent
            aria-busy={panelPending || undefined}
            className={styles.panel}
            key={value}
            value={value}
          >
            {value === activeView ? (
              <div {...applyStyles(panelPending && styles.panelPending)}>{panel}</div>
            ) : null}
          </TabsContent>
        ))}
      </Tabs>
      <div {...applyStyles(styles.metaBar)}>
        <Caption as="p" className={styles.zone}>
          <ClockIcon aria-hidden="true" {...applyStyles(styles.zoneIcon)} />
          {t("fixture.timeZone", { zone: view.timeZone })}
        </Caption>
        <Caption as="p" role="status">
          {t("fixture.summary", { count: shownFiltered.length, dates: shownDays })}
        </Caption>
        {commonSlots ? (
          <Caption as="p" className={styles.zone}>
            <SoccerBallIcon aria-hidden="true" {...applyStyles(styles.zoneIcon)} />
            {t("fixture.perEncounter", { count: commonSlots })}
          </Caption>
        ) : null}
      </div>
    </div>
  );
}

function searchFilters(search: FixtureCalendarSearch): FixtureCalendarFilters {
  return { teamId: search.team ?? null, roundId: search.round ?? null };
}

/**
 * The active view. Memoized with stable entry lists, so a change of filter,
 * month or day re-renders it only once the deferred search catches up, never during the
 * click that asked for it. A change of view still renders at once: it mounts another panel.
 */
const FixtureCalendarPanel = memo(function FixtureCalendarPanel({
  activeView,
  entries,
  filtered,
  competitionName,
  commonSlots,
  focusRound,
  day,
  month: chosenMonth,
  now,
  onChangeSelection,
  onResetFilters,
  round,
  team,
  view,
  ...scope
}: FixtureCalendarScope & {
  readonly competitionName?: string;
  readonly commonSlots: number | null;
  readonly focusRound?: string;
  readonly activeView: FixtureCalendarViewKind;
  readonly view: CompetitionFixtureView;
  readonly now: Date;
  readonly entries: readonly FixtureCalendarEntry[];
  readonly filtered: readonly FixtureCalendarEntry[];
  readonly team: string | null;
  readonly round: string | null;
  readonly month: FixtureCalendarSearch["month"];
  readonly day: FixtureCalendarSearch["day"];
  readonly onChangeSelection: (patch: Partial<FixtureCalendarSearch>) => void;
  readonly onResetFilters: () => void;
}) {
  const { locale, t } = useI18n();
  const today = zonedDateKey(now.toISOString(), view.timeZone);
  const format = fixtureCalendarFormat(locale, view.timeZone, t, view.stages.length, commonSlots);
  const filters = { teamId: team, roundId: round };
  const days = fixtureCalendarDays(filtered);
  const nextDate = nextFixtureDate(filtered, today);
  const focus = fixtureFocus(filtered, now, day, focusRound);
  const month = chosenMonth ?? (focus ? monthOf(focus.date) : initialFixtureMonth(filtered, today));
  const selectedDay =
    focus && monthOf(focus.date) === month ? focus.date : defaultFixtureDay(days, month, today);
  const selectDay = (date: string) =>
    onChangeSelection({ day: date, month: monthOf(date), focusRound: undefined });
  if (!focus) {
    return (
      <EmptyState visual="filtered">
        <EmptyStateCopy>
          <EmptyStateTitle>{t("fixture.filtered.title")}</EmptyStateTitle>
          <EmptyStateDescription>{t("fixture.filtered.description")}</EmptyStateDescription>
        </EmptyStateCopy>
        <EmptyStateActions>
          <Button dense onClick={onResetFilters} variant="outline">
            {t("fixture.filters.reset")}
          </Button>
        </EmptyStateActions>
      </EmptyState>
    );
  }
  switch (activeView) {
    case "agenda":
      return (
        <FixtureCalendarAgenda
          selectedDay={focus.date}
          onSelectDay={selectDay}
          days={days}
          format={format}
          nextDate={nextDate}
          {...scope}
        />
      );
    case "month":
      return (
        <FixtureCalendarMonth
          days={days}
          format={format}
          month={month}
          onOpenRound={(id) =>
            onChangeSelection({ view: "rounds", focusRound: id, day: selectedDay ?? undefined })
          }
          onMonthChange={(next) => {
            const date = defaultFixtureDay(days, next, today);
            onChangeSelection({ month: next, day: date ?? undefined, focusRound: undefined });
          }}
          onSelectDay={selectDay}
          selectedDay={selectedDay}
          today={today}
          {...scope}
        />
      );
    case "rounds":
      return (
        <FixtureCalendarRounds
          boards={fixtureRoundBoards(view, entries, filters)}
          activeId={
            filters.roundId ??
            fixtureCalendarRounds(view).find((item) => item.id === focusRound)?.id ??
            focus.roundId
          }
          competitionName={competitionName}
          onSelect={(column) => {
            const date = column.entries[0]?.date ?? column.firstDate;
            onChangeSelection({
              focusRound: column.id,
              day: date ?? undefined,
              month: date ? monthOf(date) : undefined,
            });
          }}
          format={format}
          {...scope}
        />
      );
    default: {
      const exhaustive: never = activeView;
      return exhaustive;
    }
  }
});
