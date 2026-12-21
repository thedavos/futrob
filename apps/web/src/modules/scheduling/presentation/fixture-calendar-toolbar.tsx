import { OptionSelect } from "@/shared/presentation/option-select.tsx";
import type { RefObject } from "react";
import {
  CalendarBlankIcon,
  FunnelSimpleIcon,
  RowsIcon,
  ListBulletsIcon,
} from "@phosphor-icons/react";
import { applyStyles, Button, Caption, TabsList, TabsTrigger, vis } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  hasFixtureFilters,
  type FixtureCalendarFilters,
  type FixtureCalendarTeam,
  type FixtureCalendarRound,
} from "./fixture-calendar-model.ts";
import { styles } from "./fixture-calendar.styles.ts";
import {
  fixtureRoundLabel,
  fixtureSideLabel,
  fixtureStageLabel,
} from "./competition-fixture-labels.ts";

const ALL = "all";

export function FixtureCalendarToolbar({
  teams,
  rounds,
  showStage,
  filters,
  changeFilters,
  resetFilters,
  expanded,
  toggleFilters,
  filterButton,
  teamTrigger,
}: {
  readonly teams: readonly FixtureCalendarTeam[];
  readonly rounds: readonly FixtureCalendarRound[];
  readonly showStage: boolean;
  readonly filters: FixtureCalendarFilters;
  readonly changeFilters: (next: FixtureCalendarFilters) => void;
  readonly resetFilters: () => void;
  readonly expanded: boolean;
  readonly toggleFilters: () => void;
  readonly filterButton: RefObject<HTMLButtonElement | null>;
  readonly teamTrigger: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useI18n();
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
        label: showStage
          ? t("fixture.filters.roundOption", {
              stage: fixtureStageLabel(round.stageKind, t),
              round: label,
            })
          : label,
      };
    }),
  ];

  const views = [
    { value: "agenda", label: t("fixture.views.agenda"), icon: ListBulletsIcon },
    { value: "rounds", label: t("fixture.views.rounds"), icon: RowsIcon },
    { value: "month", label: t("fixture.views.month"), icon: CalendarBlankIcon },
  ];
  return (
    <>
      <div {...applyStyles(styles.toolbar)}>
        <TabsList aria-label={t("fixture.views.label")}>
          {views.map(({ icon: Icon, label, value }) => (
            <TabsTrigger key={value} value={value}>
              <Icon aria-hidden="true" {...applyStyles(styles.desktop)} />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <Button
          size="icon"
          variant={hasFixtureFilters(filters) ? "secondary" : "outline"}
          className={styles.mobile}
          ref={filterButton}
          aria-label={t("fixture.filters.label")}
          aria-controls="fixture-filters"
          aria-expanded={expanded}
          onClick={toggleFilters}
        >
          <FunnelSimpleIcon aria-hidden="true" />
        </Button>
        <div
          id="fixture-filters"
          aria-label={t("fixture.filters.label")}
          role="group"
          {...applyStyles(styles.controls, !expanded && styles.controlsClosed)}
        >
          {(
            [
              {
                key: "teamId",
                label: t("fixture.filters.team"),
                items: teamItems,
                ref: teamTrigger,
              },
              {
                key: "roundId",
                label: t("fixture.filters.round"),
                items: roundItems,
                ref: undefined,
              },
            ] as const
          ).map(({ key, label, items, ref }) => (
            <div key={key} {...applyStyles(styles.filterSlot)}>
              <label htmlFor={`fixture-${key}`} {...applyStyles(vis.srOnly)}>
                {label}
              </label>
              <OptionSelect
                items={items}
                onValueChange={(value) =>
                  changeFilters({
                    ...filters,
                    [key]: !value || value === ALL ? null : String(value),
                  })
                }
                value={filters[key] ?? ALL}

                className={styles.filterTrigger}
                dense
                id={`fixture-${key}`}
                ref={ref}
                teamOptions={key === "teamId"}
                allTeamsValue={ALL}
              />
            </div>
          ))}
          {hasFixtureFilters(filters) ? (
            <Button dense onClick={resetFilters} variant="ghost">
              {t("fixture.filters.reset")}
            </Button>
          ) : null}
        </div>
      </div>
      {hasFixtureFilters(filters) && !expanded ? (
        <div {...applyStyles(styles.mobile, styles.filterSummary)}>
          <Caption as="span">
            {[
              filters.teamId
                ? teamItems.find((item) => item.value === filters.teamId)?.label
                : null,
              filters.roundId
                ? roundItems.find((item) => item.value === filters.roundId)?.label
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Caption>
          <Button variant="ghost" onClick={resetFilters}>
            {t("fixture.filters.reset")}
          </Button>
        </div>
      ) : null}
    </>
  );
}
