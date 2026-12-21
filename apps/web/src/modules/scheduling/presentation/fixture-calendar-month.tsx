import { ArrowRightIcon, CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Caption, Heading, typography } from "@futrob/ui";
import { fixtureRoundLabel } from "./competition-fixture-labels.ts";
import {
  dayOfMonth,
  formatMonthKey,
  monthOf,
  monthWeeks,
  shiftMonth,
  weekdayNames,
  type DateKey,
  type MonthKey,
} from "@/shared/presentation/date-picker/calendar-dates.ts";
import { adjacentFixtureMonth, type FixtureCalendarDay } from "./fixture-calendar-model.ts";
import {
  FixtureDay,
  type FixtureCalendarFormat,
  type FixtureCalendarScope,
} from "./fixture-calendar-parts.tsx";
import { monthStyles as styles } from "./fixture-calendar-month.styles.ts";

export function FixtureCalendarMonth({
  days,
  format,
  month,
  onMonthChange,
  onSelectDay,
  onOpenRound,
  selectedDay,
  today,
  ...scope
}: FixtureCalendarScope & {
  readonly days: readonly FixtureCalendarDay[];
  readonly format: FixtureCalendarFormat;
  readonly month: MonthKey;
  readonly onMonthChange: (month: MonthKey) => void;
  readonly onSelectDay: (date: DateKey) => void;
  readonly onOpenRound: (id: string) => void;
  readonly selectedDay: DateKey | null;
  readonly today: DateKey;
}) {
  const { t, locale } = format;
  const byDate = new Map(days.filter((d) => monthOf(d.date) === month).map((d) => [d.date, d]));
  const selected = selectedDay ? byDate.get(selectedDay) : undefined;
  const rounds = new Map(selected?.entries.map((entry) => [entry.roundId, entry.roundName]));
  return (
    <div {...applyStyles(styles.layout)}>
      <section aria-labelledby="fixture-month-title" {...applyStyles(styles.month)}>
        <div {...applyStyles(styles.toolbar)}>
          <Button
            dense
            size="icon"
            variant="ghost"
            aria-label={t("fixture.month.previous")}
            onClick={() => onMonthChange(shiftMonth(month, -1))}
          >
            <CaretLeftIcon aria-hidden="true" />
          </Button>
          <Heading as="h2" id="fixture-month-title" className={typography.title}>
            {formatMonthKey(month, locale)}
          </Heading>
          <Button
            dense
            size="icon"
            variant="ghost"
            aria-label={t("fixture.month.next")}
            onClick={() => onMonthChange(shiftMonth(month, 1))}
          >
            <CaretRightIcon aria-hidden="true" />
          </Button>
        </div>
        <div {...applyStyles(styles.grid)} aria-hidden="true">
          {weekdayNames(locale, "short").map((name) => (
            <Caption as="span" key={name} className={styles.weekday}>
              {name}
            </Caption>
          ))}
        </div>
        <ol aria-label={t("fixture.month.label")} {...applyStyles(styles.grid)}>
          {monthWeeks(month)
            .flat()
            .map((date, index) => {
              if (!date) return <li key={index} aria-hidden="true" />;
              const day = byDate.get(date);
              const active = date === selectedDay;
              return (
                <li
                  key={date}
                  aria-current={date === today ? "date" : undefined}
                  {...applyStyles(styles.cell, date === today && styles.today)}
                >
                  {day ? (
                    <button
                      type="button"
                      aria-label={t("fixture.month.day", {
                        date: format.longDate(date),
                        count: day.entries.length,
                      })}
                      aria-pressed={active}
                      onClick={() => onSelectDay(date)}
                      {...applyStyles(typography.label, styles.day, active && styles.selected)}
                    >
                      {dayOfMonth(date)}
                      <span {...applyStyles(styles.dot, active && styles.selectedDot)} />
                    </button>
                  ) : (
                    dayOfMonth(date)
                  )}
                </li>
              );
            })}
        </ol>
        <Caption as="p" className={styles.legend}>
          <span {...applyStyles(styles.dot)} />
          {t("fixture.month.activeDates", { count: byDate.size })}
        </Caption>
      </section>
      <div {...applyStyles(styles.detail)}>
        {selected ? (
          <>
            <FixtureDay compact day={selected} format={format} {...scope} />
            {[...rounds].map(([id, name]) => (
              <Button key={id} dense variant="ghost" onClick={() => onOpenRound(id)}>
                {t("fixture.rounds.open", { round: fixtureRoundLabel(name, t) })}
                <ArrowRightIcon aria-hidden="true" />
              </Button>
            ))}
          </>
        ) : (
          <>
            <Caption as="p">{t("fixture.month.emptyMonth")}</Caption>
            {(["previous", "next"] as const).map((direction) => {
              const target = adjacentFixtureMonth(days, month, direction);
              return target ? (
                <Button
                  variant="outline"
                  dense
                  key={direction}
                  onClick={() => onMonthChange(target)}
                >
                  {t("fixture.month.goTo", { month: formatMonthKey(target, locale) })}
                </Button>
              ) : null;
            })}
          </>
        )}
      </div>
    </div>
  );
}
