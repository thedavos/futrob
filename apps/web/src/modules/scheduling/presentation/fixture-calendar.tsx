import { useNavigate, useRouterState } from "@tanstack/react-router";
import { memo, useCallback, useDeferredValue, useRef } from "react";
import { CalendarBlankIcon, ClockIcon, ColumnsIcon, ListBulletsIcon } from "@phosphor-icons/react";
import {
  applyStyles,
  Button,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  vis,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import {
  fixtureRoundLabel,
  fixtureSideLabel,
  fixtureStageLabel,
} from "./competition-fixture-labels.ts";
import type { CompetitionFixtureView } from "./competition-fixture-view.ts";
import { monthOf, zonedDateKey } from "./fixture-calendar-dates.ts";
import {
  currentFixtureRoundId,
  defaultFixtureDay,
  filterFixtureEntries,
  fixtureCalendarDays,
  fixtureCalendarEntries,
  fixtureCalendarRounds,
  fixtureCalendarTeams,
  fixtureRoundBoards,
  hasFixtureFilters,
  initialFixtureMonth,
  nextFixtureDate,
  NO_FIXTURE_FILTERS,
  validFixtureFilters,
  type FixtureCalendarFilters,
} from "./fixture-calendar-model.ts";
import { FixtureCalendarAgenda } from "./fixture-calendar-agenda.tsx";
import { FixtureCalendarMonth } from "./fixture-calendar-month.tsx";
import { FixtureCalendarRounds } from "./fixture-calendar-rounds.tsx";
import { fixtureCalendarFormat, type FixtureCalendarScope } from "./fixture-calendar-parts.tsx";
import { useFixtureMonthViewFits } from "./fixture-calendar-viewport.ts";
import { styles } from "./fixture-calendar.styles.ts";
import {
  fixtureCalendarSearchSchema,
  type FixtureCalendarSearch,
} from "./fixture-calendar-search.ts";

export type FixtureCalendarViewKind = "agenda" | "month" | "rounds";

const ALL = "all";

/**
 * The schedule in three readings: Agenda (default), a month Calendar and Rounds.
 * The month needs width, so narrow screens offer only Agenda and Rounds; a reader who
 * picked the month and then narrows the window sees the Agenda instead.
 */
export function FixtureCalendar({
  initialView = "agenda",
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
  readonly initialView?: FixtureCalendarViewKind;
}) {
  const { locale, t } = useI18n();
  const monthFits = useFixtureMonthViewFits();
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
  const chosenView = selection.view ?? initialView;
  const activeView = chosenView === "month" && !monthFits ? "agenda" : chosenView;
  const format = fixtureCalendarFormat(locale, view.timeZone, t, view.stages.length);
  const teams = fixtureCalendarTeams(view, locale);
  const rounds = fixtureCalendarRounds(view);
  // The controls show the reader's latest choice; the panel and its count show `shown`.
  const filters = validFixtureFilters(searchFilters(selection), teams, rounds);
  const shownFiltered = filterFixtureEntries(
    fixtureCalendarEntries(view),
    validFixtureFilters(searchFilters(shown), teams, rounds),
  );
  const shownDays = fixtureCalendarDays(shownFiltered).length;

  // The month and day follow the filters: a new filter reopens on its next date.
  const changeFilters = useCallback(
    (next: FixtureCalendarFilters) => {
      changeSelection({
        team: next.teamId ?? undefined,
        round: next.roundId ?? undefined,
        month: undefined,
        day: undefined,
      });
    },
    [changeSelection],
  );

  const resetFilters = useCallback(() => {
    changeFilters(NO_FIXTURE_FILTERS);
    teamTrigger.current?.focus();
  }, [changeFilters]);

  const teamItems = [
    { value: ALL, label: t("fixture.filters.allTeams") },
    ...teams.map((team) => ({
      value: team.teamId,
      label:
        team.name ??
        fixtureSideLabel(
          { kind: "team", teamId: team.teamId, name: null, withdrawn: false, tieBreak: null },
          t,
        ),
    })),
  ];
  const roundItems = [
    { value: ALL, label: t("fixture.filters.allRounds") },
    ...rounds.map((round) => {
      const label = fixtureRoundLabel(round.name, t);
      return {
        value: round.id,
        label: format.showStage
          ? t("fixture.filters.roundOption", {
              stage: fixtureStageLabel(round.stageKind, t),
              round: label,
            })
          : label,
      };
    }),
  ];

  const views: { value: FixtureCalendarViewKind; label: string; icon: typeof ListBulletsIcon }[] = [
    { value: "agenda", label: t("fixture.views.agenda"), icon: ListBulletsIcon },
    ...(monthFits
      ? [{ value: "month" as const, label: t("fixture.views.month"), icon: CalendarBlankIcon }]
      : []),
    { value: "rounds", label: t("fixture.views.rounds"), icon: ColumnsIcon },
  ];

  const panel = (
    <FixtureCalendarPanel
      activeView={activeView}
      competitionId={scope.competitionId}
      day={shown.day}
      month={shown.month}
      now={now}
      onChangeSelection={changeSelection}
      onResetFilters={resetFilters}
      organizationId={scope.organizationId}
      round={shown.round}
      team={shown.team}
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
        <div {...applyStyles(styles.toolbar)}>
          <TabsList aria-label={t("fixture.views.label")}>
            {views.map(({ icon: Icon, label, value }) => (
              <TabsTrigger key={value} value={value}>
                <Icon aria-hidden="true" />
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          <div
            aria-label={t("fixture.filters.label")}
            role="group"
            {...applyStyles(styles.controls)}
          >
            <div {...applyStyles(styles.filterSlot)}>
              <label htmlFor="fixture-team-filter" {...applyStyles(vis.srOnly)}>
                {t("fixture.filters.team")}
              </label>
              <Select
                items={teamItems}
                onValueChange={(value) =>
                  changeFilters({
                    ...filters,
                    teamId: !value || value === ALL ? null : String(value),
                  })
                }
                value={filters.teamId ?? ALL}
              >
                <SelectTrigger
                  className={styles.filterTrigger}
                  dense
                  id="fixture-team-filter"
                  ref={teamTrigger}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {teamItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div {...applyStyles(styles.filterSlot)}>
              <label htmlFor="fixture-round-filter" {...applyStyles(vis.srOnly)}>
                {t("fixture.filters.round")}
              </label>
              <Select
                items={roundItems}
                onValueChange={(value) =>
                  changeFilters({
                    ...filters,
                    roundId: !value || value === ALL ? null : String(value),
                  })
                }
                value={filters.roundId ?? ALL}
              >
                <SelectTrigger className={styles.filterTrigger} dense id="fixture-round-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roundItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {hasFixtureFilters(filters) ? (
              <Button dense onClick={resetFilters} variant="ghost">
                {t("fixture.filters.reset")}
              </Button>
            ) : null}
          </div>
        </div>
        <div {...applyStyles(styles.metaBar)}>
          <Caption as="p" className={styles.status} role="status">
            {t("fixture.summary", { count: shownFiltered.length, dates: shownDays })}
          </Caption>
          <Caption as="p" className={styles.zone}>
            <ClockIcon aria-hidden="true" {...applyStyles(styles.zoneIcon)} />
            {t("fixture.timeZone", { zone: view.timeZone })}
          </Caption>
        </div>
        {views.map(({ value }) => (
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
    </div>
  );
}

function searchFilters(search: FixtureCalendarSearch): FixtureCalendarFilters {
  return { teamId: search.team ?? null, roundId: search.round ?? null };
}

/**
 * The visible reading of the schedule. Memoized on primitive props, so a change of filter,
 * month or day re-renders it only once the deferred search catches up, never during the
 * click that asked for it. A change of view still renders at once: it mounts another panel.
 */
const FixtureCalendarPanel = memo(function FixtureCalendarPanel({
  activeView,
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
  readonly activeView: FixtureCalendarViewKind;
  readonly view: CompetitionFixtureView;
  readonly now: Date;
  readonly team: string | undefined;
  readonly round: string | undefined;
  readonly month: FixtureCalendarSearch["month"];
  readonly day: FixtureCalendarSearch["day"];
  readonly onChangeSelection: (patch: Partial<FixtureCalendarSearch>) => void;
  readonly onResetFilters: () => void;
}) {
  const { locale, t } = useI18n();
  const today = zonedDateKey(now.toISOString(), view.timeZone);
  const format = fixtureCalendarFormat(locale, view.timeZone, t, view.stages.length);
  const entries = fixtureCalendarEntries(view);
  const filters = validFixtureFilters(
    { teamId: team ?? null, roundId: round ?? null },
    fixtureCalendarTeams(view, locale),
    fixtureCalendarRounds(view),
  );
  const filtered = filterFixtureEntries(entries, filters);
  const days = fixtureCalendarDays(filtered);
  const nextDate = nextFixtureDate(filtered, today);
  const month = chosenMonth ?? initialFixtureMonth(filtered, today);
  const openDay = day && monthOf(day) === month ? day : null;
  const selectedDay = openDay ?? defaultFixtureDay(days, month, today);

  if (filtered.length === 0) {
    return (
      <EmptyState>
        <EmptyStateCopy>
          <EmptyStateTitle>{t("fixture.filtered.title")}</EmptyStateTitle>
          <EmptyStateDescription>{t("fixture.filtered.description")}</EmptyStateDescription>
        </EmptyStateCopy>
        <EmptyStateActions>
          <Button onClick={onResetFilters} variant="outline">
            {t("fixture.filters.reset")}
          </Button>
        </EmptyStateActions>
      </EmptyState>
    );
  }
  switch (activeView) {
    case "agenda":
      return <FixtureCalendarAgenda days={days} format={format} nextDate={nextDate} {...scope} />;
    case "month":
      return (
        <FixtureCalendarMonth
          days={days}
          format={format}
          month={month}
          nextDate={nextDate}
          onCloseDay={() => {
            onChangeSelection({ day: undefined });
          }}
          onMonthChange={(next) => {
            onChangeSelection({ month: next, day: undefined });
          }}
          onSelectDay={(selected) => {
            onChangeSelection({ month: monthOf(selected), day: selected });
          }}
          openDay={openDay}
          selectedDay={selectedDay}
          timeZone={view.timeZone}
          today={today}
          {...scope}
        />
      );
    case "rounds":
      return (
        <FixtureCalendarRounds
          boards={fixtureRoundBoards(view, entries, filters)}
          currentRoundId={currentFixtureRoundId(entries, today)}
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
