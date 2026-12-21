import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Caption, SectionTitle } from "@futrob/ui";
import { fixtureRoundLabel, fixtureStageLabel } from "./competition-fixture-labels.ts";
import { fixtureAgendaIndex, type FixtureCalendarDay } from "./fixture-calendar-model.ts";
import {
  FixtureDay,
  type FixtureCalendarFormat,
  type FixtureCalendarScope,
} from "./fixture-calendar-parts.tsx";
import { styles } from "./fixture-calendar.styles.ts";

function revealDate(node: HTMLButtonElement | null) {
  const nav = node?.closest("nav");
  if (!node || !nav) return;
  nav.scrollLeft = node.offsetLeft - (nav.clientWidth - node.offsetWidth) / 2;
  nav.scrollTop = node.offsetTop - (nav.clientHeight - node.offsetHeight) / 2;
}

export function FixtureCalendarAgenda({
  days,
  format,
  nextDate,
  selectedDay,
  onSelectDay,
  ...scope
}: FixtureCalendarScope & {
  readonly days: readonly FixtureCalendarDay[];
  readonly format: FixtureCalendarFormat;
  readonly nextDate: string | null;
  readonly selectedDay: string;
  readonly onSelectDay: (date: string) => void;
}) {
  const { t } = format;
  const index = Math.max(
    0,
    days.findIndex((day) => day.date === selectedDay),
  );
  const previous = days[Math.max(0, index - 2)],
    next = days[index + 2];
  return (
    <div {...applyStyles(styles.agendaLayout)}>
      <aside aria-labelledby="fixture-agenda-jump" {...applyStyles(styles.aside)}>
        <SectionTitle as="h2" id="fixture-agenda-jump" className={styles.desktop}>
          {t("fixture.agenda.jumpTo")}
        </SectionTitle>
        <nav aria-label={t("fixture.agenda.jumpLabel")} {...applyStyles(styles.indexNav)}>
          {fixtureAgendaIndex(days).map((group) => (
            <div key={group.key} {...applyStyles(styles.indexGroup)}>
              {format.showStage && group.stageKind ? (
                <Caption as="p" className={styles.indexStage}>
                  {fixtureStageLabel(group.stageKind, t)}
                </Caption>
              ) : null}
              {group.items.map((item) => {
                const active = item.date === selectedDay;
                const label = item.roundName
                  ? fixtureRoundLabel(item.roundName, t)
                  : format.shortDate(item.date);
                return (
                  <button
                    type="button"
                    aria-pressed={active}
                    ref={active ? revealDate : undefined}
                    key={item.date}
                    onClick={() => onSelectDay(item.date)}
                    {...applyStyles(styles.indexLink, active && styles.indexLinkNext)}
                  >
                    <span>{label}</span>
                    <span {...applyStyles(styles.indexDate, active && styles.indexDateNext)}>
                      {item.roundName ? format.compactDate(item.date) : item.count}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>
      <div {...applyStyles(styles.dayList)} aria-label={t("fixture.agenda.label")} role="group">
        {days.slice(index, index + 2).map((day) => (
          <FixtureDay
            key={day.date}
            day={day}
            format={format}
            isNext={day.date === nextDate}
            {...scope}
          />
        ))}
        {days.length > 2 ? (
          <div {...applyStyles(styles.pager)}>
            <Button
              variant="ghost"
              dense
              disabled={!index}
              onClick={() => previous && onSelectDay(previous.date)}
            >
              <ArrowLeftIcon aria-hidden="true" />
              {t("fixture.agenda.previous")}
            </Button>
            <Button
              variant="ghost"
              dense
              disabled={!next}
              onClick={() => next && onSelectDay(next.date)}
            >
              {t("fixture.agenda.next")}
              <ArrowRightIcon aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
