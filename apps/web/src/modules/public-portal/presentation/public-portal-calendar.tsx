import { useRef, useState } from "react";
import { useHydrated } from "@tanstack/react-router";
import { CaretRightIcon, ColumnsIcon, ListBulletsIcon } from "@phosphor-icons/react";
import {
  MatchShareButton,
  type ResultSharing,
  type FixtureSharing,
} from "./result-share-dialog.tsx";
import { shareableRound, RoundShareButton, type RoundSharing } from "./round-share-button.tsx";
import type { PublicCompetitionStatusDto, PublicCalendarEntryDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useExternalSync,
} from "@futrob/ui";
import emptyFixturesUrl from "@/assets/illustration-pending-fixtures.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { calendarRoundAnchor } from "./public-portal-fragments.ts";
import {
  calendarDayLabel,
  calendarDays,
  calendarRoundId,
  calendarRoundLabel,
  calendarRounds,
  calendarTeamNames,
  filterCalendarEntries,
  type PortalCalendarFilters,
  type PortalRef,
} from "./public-portal-model.ts";
import type { CalendarSections } from "./public-portal-calendar-picker.tsx";
import { CalendarGroupHeader } from "./public-portal-calendar-navigation.tsx";
import { AgendaTeamBar } from "./public-portal-agenda-team-bar.tsx";
import { CalendarFilters } from "./public-portal-calendar-filters.tsx";
import { calendarHighlights, CalendarMatchesSummary } from "./public-portal-calendar-summary.tsx";
import { PortalEncounterList } from "./public-portal-shared.tsx";
import { PortalEmptySection } from "./public-portal-empty-section.tsx";
import { calendarStyles } from "./public-portal-calendar.styles.ts";
import type { PortalCalendar } from "./public-portal-cover.tsx";

export { PortalCoverView, type PortalCalendar } from "./public-portal-cover.tsx";

type CalendarViewMode = "rounds" | "agenda";

function PortalNoFixture({
  approvedTeamCount,
  finished,
  portalRef,
}: {
  readonly approvedTeamCount?: number;
  readonly finished: boolean;
  readonly portalRef?: PortalRef;
}) {
  const { t } = useI18n();
  const hasTeams = approvedTeamCount !== undefined && approvedTeamCount > 0;
  return (
    <PortalEmptySection
      title={t(finished ? "portal.calendar.empty.finished" : "portal.calendar.empty.title")}
      description={finished ? undefined : t("portal.calendar.empty.description")}
      illustration={emptyFixturesUrl}
      portalRef={portalRef}
      destination={hasTeams ? "teams" : "rules"}
      label={
        hasTeams
          ? t("portal.calendar.empty.teams", { count: approvedTeamCount })
          : t("portal.calendar.empty.rules")
      }
    />
  );
}

/** Public rounds and agenda share the same filters and highlighted matches. */
export function PortalCalendarView({
  approvedTeamCount,
  calendar,
  portalRef,
  sharing,
  team = null,
  status = "published",
  onTeamChange,
}: {
  readonly approvedTeamCount?: number;
  readonly calendar: PortalCalendar;
  readonly sharing?: ResultSharing & Partial<FixtureSharing> & { readonly round?: RoundSharing };
  readonly portalRef?: PortalRef;
  readonly team?: string | null;
  readonly status?: PublicCompetitionStatusDto;
  readonly onTeamChange?: (team: string | null) => void;
}) {
  const { locale, t } = useI18n();
  const activeTab = useRef<HTMLButtonElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLElement>(null);
  // Focus a club on client navigation, but leave initial document focus alone during hydration.
  const hydrated = useHydrated();
  const previousTeam = useRef(hydrated ? null : team);
  // Following a club can remove the focused link, or the entire summary for a single round.
  useExternalSync(() => {
    if (team !== previousTeam.current && document.activeElement === document.body) {
      (summary.current ?? activeTab.current)?.focus();
    }
    previousTeam.current = team;
  }, [team]);

  const teams = calendarTeamNames(calendar.entries, locale);
  const allRounds = calendarRounds(calendar.entries);

  const [view, setView] = useState<CalendarViewMode>("rounds");
  const [filters, setFilters] = useState<PortalCalendarFilters>({
    team,
    round: null,
    status: null,
  });

  const restoringTeam = useRef(false);
  useExternalSync(() => {
    if (restoringTeam.current) {
      restoringTeam.current = false;
      summary.current?.focus();
    }
  }, [filters]);

  if (calendar.entries.length === 0) {
    return (
      <PortalNoFixture
        approvedTeamCount={approvedTeamCount}
        finished={status === "finished"}
        portalRef={portalRef}
      />
    );
  }

  const renderAction = (entry: PublicCalendarEntryDto) => {
    if (!sharing) return null;
    const matchup = t("portal.encounter.label", {
      home: entry.homeTeamName,
      away: entry.awayTeamName,
    });
    if (entry.status === "official" && entry.score?.length && entry.resultRef)
      return (
        <MatchShareButton iconOnly {...sharing} resultRef={entry.resultRef} matchup={matchup} />
      );
    if (entry.status === "scheduled" && !entry.score && entry.fixtureRef && sharing.readFixture)
      return (
        <MatchShareButton
          iconOnly
          portalRef={sharing.portalRef}
          readFixture={sharing.readFixture}
          fixtureRef={entry.fixtureRef}
          matchup={matchup}
        />
      );
    return null;
  };
  const numbers = new Set<number>();
  const repeated = new Set<number>();
  const roundSizes = new Map<string, number>();
  for (const round of allRounds) {
    if (numbers.has(round.roundNumber)) repeated.add(round.roundNumber);
    numbers.add(round.roundNumber);
    roundSizes.set(calendarRoundId(round), round.entries.length);
  }
  const selectedRound = allRounds.find((round) => calendarRoundId(round) === filters.round);
  const selectedTeam = onTeamChange ? team : filters.team;
  const activeFilters: PortalCalendarFilters = {
    team: selectedTeam && teams.includes(selectedTeam) ? selectedTeam : null,
    round: selectedRound ? filters.round : null,
    status: filters.status,
  };
  const hasActiveFilters = Object.values(activeFilters).some((value) => value !== null);
  const filtered = hasActiveFilters
    ? filterCalendarEntries(calendar.entries, activeFilters)
    : calendar.entries;
  // One ordered set of targets for the list, its arrows and the jump menu.
  const sections: CalendarSections =
    view === "rounds"
      ? {
          kind: "rounds",
          groups: (hasActiveFilters ? calendarRounds(filtered) : allRounds).map((round) => ({
            ...round,
            id: repeated.has(round.roundNumber)
              ? "calendar-" + calendarRoundId(round)
              : calendarRoundAnchor(round.roundNumber),
            title: repeated.has(round.roundNumber)
              ? calendarRoundLabel(round, t)
              : t("portal.calendar.round", { round: round.roundNumber }),
          })),
        }
      : {
          kind: "agenda",
          timeZone: calendar.timeZone,
          groups: calendarDays(filtered, calendar.timeZone).map((day) => ({
            ...day,
            id: `calendar-day-${day.dateKey}`,
            title: calendarDayLabel(day.firstIso, calendar.timeZone, locale),
            shortTitle: calendarDayLabel(day.firstIso, calendar.timeZone, locale, "short"),
          })),
        };
  const { groups } = sections;
  const highlights =
    (activeFilters.team || allRounds.length > 1) &&
    !activeFilters.status &&
    activeFilters.round === null
      ? calendarHighlights(filtered, status)
      : undefined;

  const changeFilters = (patch: Partial<PortalCalendarFilters>) => {
    if (onTeamChange && "team" in patch) onTeamChange(patch.team ?? null);
    else setFilters((current) => ({ ...current, ...patch }));
  };

  const resetFilters = () => {
    setFilters({ team: null, round: null, status: null });
    if (team) onTeamChange?.(null);
    activeTab.current?.focus();
  };

  const recovery =
    !filtered.length && activeFilters.team
      ? {
          team: activeFilters.team,
          count: filterCalendarEntries(calendar.entries, {
            team: activeFilters.team,
            round: null,
            status: null,
          }).length,
        }
      : null;
  const filteredEmpty = (
    <EmptyState>
      <EmptyStateCopy className={calendarStyles.emptyCopy}>
        <EmptyStateTitle>
          {recovery
            ? t("portal.calendar.filteredEmpty.teamTitle", {
                round: selectedRound?.roundNumber ?? "",
                status: activeFilters.status ?? "",
              })
            : t("portal.calendar.filteredEmpty.title")}
        </EmptyStateTitle>
        <EmptyStateDescription>
          {recovery
            ? t("portal.calendar.filteredEmpty.teamDescription", recovery)
            : t("portal.calendar.filteredEmpty.description")}
        </EmptyStateDescription>
      </EmptyStateCopy>
      <EmptyStateActions className={calendarStyles.emptyActions}>
        {recovery ? (
          <Button
            onClick={() => {
              restoringTeam.current = true;
              changeFilters({ round: null, status: null });
            }}
            type="button"
            variant="outline"
            className={calendarStyles.emptyAction}
          >
            <span>{t("portal.calendar.filteredEmpty.teamAction", recovery)}</span>
            <CaretRightIcon aria-hidden="true" size={14} />
          </Button>
        ) : null}
        <Button
          onClick={resetFilters}
          type="button"
          variant={recovery ? "ghost" : "outline"}
          className={calendarStyles.emptyAction}
        >
          {t("portal.calendar.filter.clear")}
        </Button>
      </EmptyStateActions>
    </EmptyState>
  );

  // A stale team link must not silently show every other team's matches.
  if (selectedTeam && !activeFilters.team) return filteredEmpty;

  const list =
    groups.length === 0
      ? filteredEmpty
      : groups.map((group, index) => (
          <section
            key={group.id}
            id={"roundNumber" in group ? calendarRoundId(group) : undefined}
            aria-labelledby={group.id}
            {...applyStyles(calendarStyles.group)}
          >
            <CalendarGroupHeader
              current={group}
              sections={sections}
              index={index}
              hydrated={hydrated}
            />
            {"roundNumber" in group &&
            sharing?.round &&
            group.entries.length === roundSizes.get(calendarRoundId(group)) &&
            shareableRound(group) ? (
              <div {...applyStyles(calendarStyles.roundAction)}>
                <RoundShareButton matches={sharing} round={group} sharing={sharing.round} />
              </div>
            ) : null}
            <PortalEncounterList
              renderAction={renderAction}
              anchors={highlights}
              linkMatches={
                "roundNumber" in group &&
                (group.entries.length > 1 || repeated.has(group.roundNumber))
              }
              entries={group.entries}
              selectedTeam={activeFilters.team}
              agenda={view === "agenda"}
              timeZone={calendar.timeZone}
            />
          </section>
        ));

  return (
    <div {...applyStyles(calendarStyles.root)}>
      {highlights && (highlights.size > 0 || activeFilters.team) ? (
        <CalendarMatchesSummary
          ref={summary}
          highlights={highlights}
          portalRef={portalRef}
          team={activeFilters.team}
          timeZone={calendar.timeZone}
          status={status}
        />
      ) : null}
      <Tabs
        className={calendarStyles.tabs}
        onValueChange={(value) => {
          if (value === "rounds" || value === "agenda") setView(value);
        }}
        value={view}
        variant="pills"
      >
        <div ref={toolbar} {...applyStyles(calendarStyles.toolbar)}>
          <TabsList className={calendarStyles.views} aria-label={t("portal.calendar.views.label")}>
            <TabsTrigger
              className={calendarStyles.view}
              value="rounds"
              ref={view === "rounds" ? activeTab : undefined}
            >
              <ColumnsIcon aria-hidden="true" {...applyStyles(calendarStyles.tabIcon)} />
              {t("portal.calendar.views.rounds")}
            </TabsTrigger>
            <TabsTrigger
              className={calendarStyles.view}
              value="agenda"
              ref={view === "agenda" ? activeTab : undefined}
            >
              <ListBulletsIcon aria-hidden="true" {...applyStyles(calendarStyles.tabIcon)} />
              {t("portal.calendar.views.agenda")}
            </TabsTrigger>
          </TabsList>

          <CalendarFilters
            teams={teams}
            allRounds={allRounds}
            activeFilters={activeFilters}
            shown={filtered.length}
            total={calendar.entries.length}
            timeZone={calendar.timeZone}
            onChange={changeFilters}
            onReset={resetFilters}
          />
        </div>

        {sections.kind === "agenda" && teams.length > 1 ? (
          <AgendaTeamBar
            toolbar={toolbar}
            days={sections.groups}
            teams={teams}
            calendar={calendar}
            roundLabel={selectedRound && calendarRoundLabel(selectedRound, t)}
            filters={activeFilters}
            onChange={(next) => changeFilters({ team: next })}
          />
        ) : null}
        <TabsContent className={calendarStyles.panel} value="rounds">
          {view === "rounds" ? list : null}
        </TabsContent>
        <TabsContent className={calendarStyles.panel} value="agenda">
          {view === "agenda" ? list : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}
