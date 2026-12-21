import { CaretLeftIcon, CaretRightIcon, TrophyIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Caption, Heading, typography } from "@futrob/ui";
import { dateKeyInstant } from "@/shared/presentation/date-picker/calendar-dates.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import stadium from "@/assets/landing-stadium-small.webp";
import { fixtureRoundLabel, fixtureStageLabel } from "./competition-fixture-labels.ts";
import {
  fixtureCalendarDays,
  type FixtureRoundBoard,
  type FixtureRoundColumn,
} from "./fixture-calendar-model.ts";
import {
  FixtureDay,
  type FixtureCalendarFormat,
  type FixtureCalendarScope,
} from "./fixture-calendar-parts.tsx";
import { roundStyles as styles } from "./fixture-calendar-rounds.styles.ts";

function revealRound(node: HTMLButtonElement | null) {
  const strip = node?.parentElement;
  if (!node || !strip) return;
  const reveal = () => {
    strip.scrollLeft = node.offsetLeft - (strip.clientWidth - node.offsetWidth) / 2;
  };
  reveal();
  if (!globalThis.ResizeObserver) return;
  const observer = new ResizeObserver(reveal);
  observer.observe(strip);
  observer.observe(node);
  return () => observer.disconnect();
}

function dateRange(column: FixtureRoundColumn, format: FixtureCalendarFormat) {
  const { firstDate, lastDate } = column;
  if (!firstDate) return "";
  if (!lastDate || firstDate === lastDate) return format.compactDate(firstDate);
  return getDateTimeFormat(format.locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).formatRange(dateKeyInstant(firstDate), dateKeyInstant(lastDate));
}

export function FixtureCalendarRounds({
  boards,
  activeId,
  format,
  onSelect,
  competitionName,
  ...scope
}: FixtureCalendarScope & {
  readonly boards: readonly FixtureRoundBoard[];
  readonly activeId: string;
  readonly format: FixtureCalendarFormat;
  readonly competitionName?: string;
  readonly onSelect: (column: FixtureRoundColumn) => void;
}) {
  const { t } = format;
  const rounds = boards.flatMap((board) => board.columns.map((column) => ({ column, board })));
  const index = rounds.findIndex(({ column }) => column.id === activeId);
  const selected = rounds[index];
  if (!selected) return null;
  const { column, board } = selected;
  const previous = rounds[index - 1]?.column;
  const next = rounds[index + 1]?.column;
  const days = fixtureCalendarDays(column.entries);
  const label = fixtureRoundLabel(column.name, t);
  const dates =
    days.length <= 2
      ? new Intl.ListFormat(format.locale).format(days.map((day) => format.compactDate(day.date)))
      : dateRange(column, format);
  return (
    <div {...applyStyles(styles.root)}>
      {rounds.length > 1 ? (
        <nav aria-label={t("fixture.views.rounds")} {...applyStyles(styles.strip)}>
          {rounds.map(({ column: item, board: group }) => {
            const active = item.id === activeId;
            const title = fixtureRoundLabel(item.name, t);
            const short =
              item.name.kind === "matchday"
                ? t("fixture.rounds.short", { number: item.name.number })
                : title;
            const range = dateRange(item, format);
            return (
              <button
                key={item.id}
                ref={active ? revealRound : undefined}
                type="button"
                aria-pressed={active}
                aria-label={[
                  format.showStage ? fixtureStageLabel(group.stageKind, t) : null,
                  title,
                  range,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                onClick={() => onSelect(item)}
                {...applyStyles(typography.label, styles.chip, active && styles.active)}
              >
                {short}
                {range ? (
                  <span
                    {...applyStyles(typography.caption, styles.date, active && styles.dateActive)}
                  >
                    {range}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      ) : null}
      <section aria-labelledby="fixture-round-title" {...applyStyles(styles.round)}>
        <header {...applyStyles(styles.hero)}>
          <img src={stadium} alt="" data-outline="none" {...applyStyles(styles.photo)} />
          <span aria-hidden="true" {...applyStyles(styles.shade)} />
          <div {...applyStyles(styles.copy)}>
            <span {...applyStyles(typography.caption, styles.stage)}>
              <TrophyIcon aria-hidden="true" size={16} />
              {[fixtureStageLabel(board.stageKind, t), competitionName].filter(Boolean).join(" · ")}
            </span>
            <Heading as="h2" id="fixture-round-title">
              {column.name.kind === "matchday" && board.columns.length > 1
                ? t("fixture.rounds.position", { round: label, total: board.columns.length })
                : label}
            </Heading>
            <Caption as="p" tone="default">
              {[t("fixture.encounters", { count: column.entries.length }), dates]
                .filter(Boolean)
                .join(" · ")}
            </Caption>
          </div>
          {rounds.length > 1 ? (
            <div {...applyStyles(styles.arrows)}>
              <Button
                aria-label={t("fixture.rounds.previous")}
                dense
                disabled={!previous}
                size="icon"
                variant="outline"
                onClick={() => previous && onSelect(previous)}
              >
                <CaretLeftIcon aria-hidden="true" />
              </Button>
              <Button
                aria-label={t("fixture.rounds.next")}
                dense
                disabled={!next}
                size="icon"
                variant="outline"
                onClick={() => next && onSelect(next)}
              >
                <CaretRightIcon aria-hidden="true" />
              </Button>
            </div>
          ) : null}
        </header>
        {days.length ? (
          days.map((day) => (
            <FixtureDay inRound key={day.date} day={day} format={format} {...scope} />
          ))
        ) : (
          <Caption as="p">{t("fixture.rounds.emptyRound")}</Caption>
        )}
      </section>
    </div>
  );
}
