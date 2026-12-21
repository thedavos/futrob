import { useRef, type KeyboardEvent } from "react";
import { applyStyles, Button } from "@futrob/ui";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { useI18n } from "../i18n/i18n-provider.tsx";
import {
  shiftDay,
  dayOfMonth,
  formatDateKey,
  formatMonthKey,
  monthOf,
  monthWeeks,
  shiftMonth,
  weekdayNames,
} from "./calendar-dates.ts";
import { styles } from "./date-picker.styles.ts";

const movement = new Map([
  ["ArrowLeft", -1],
  ["ArrowRight", 1],
  ["ArrowUp", -7],
  ["ArrowDown", 7],
]);

export function Calendar({
  today,
  from,
  to = "",
  min = "",
  cursor,
  onMove,
  onSelect,
}: {
  today: string;
  from: string;
  to?: string;
  min?: string;
  cursor: string;
  onMove: (day: string) => void;
  onSelect: (day: string) => void;
}) {
  const { t, locale } = useI18n();
  const focusDay = useRef<string | null>(null);
  const month = monthOf(cursor);
  const caption = formatMonthKey(month, locale);
  const rows = monthWeeks(month);
  const days = rows.flat().filter((key): key is string => key !== null);
  const first = days[0]!,
    last = days[days.length - 1]!;
  const previous = shiftMonth(month, -1),
    next = shiftMonth(month, 1);
  const canGoBack = previous >= monthOf(min) && month > "0001-01";
  const canGoNext = month < "9999-12";
  function goDay(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const delta = movement.get(event.key);
    let target: string;
    if (delta !== undefined) target = shiftDay(day, delta);
    else if (event.key === "Home") target = first;
    else if (event.key === "End") target = last;
    else if (event.key === "PageUp" && canGoBack) target = previous + "-01";
    else if (event.key === "PageDown" && canGoNext) target = next + "-01";
    else return;
    event.preventDefault();
    if (target < min) target = min;
    if (target === cursor || target.length !== 10 || target < "0001-01-01") return;
    focusDay.current = target;
    onMove(target);
  }
  return (
    <div {...applyStyles(styles.calendar)} role="group" aria-label={caption}>
      <div {...applyStyles(styles.month)}>
        <Button
          type="button"
          dense
          size="icon"
          variant="ghost"
          aria-label={t("fixture.month.previous")}
          disabled={!canGoBack}
          onClick={() => onMove(previous === monthOf(min) ? min : previous + "-01")}
        >
          <CaretLeftIcon aria-hidden size={16} />
        </Button>
        <span aria-live="polite">{caption}</span>
        <Button
          type="button"
          dense
          size="icon"
          variant="ghost"
          aria-label={t("fixture.month.next")}
          disabled={!canGoNext}
          onClick={() => onMove(next + "-01")}
        >
          <CaretRightIcon aria-hidden size={16} />
        </Button>
      </div>
      <div {...applyStyles(styles.grid)}>
        {weekdayNames(locale, "short").map((name) => (
          <span key={name} aria-hidden {...applyStyles(styles.weekday)}>
            {name.replace(".", "")}
          </span>
        ))}
        {rows.flat().map((day, index) => {
          if (!day) return <span aria-hidden key={index} />;
          const selected = day === from || day === to;
          const span = !!from && from < to;
          return (
            <button
              type="button"
              key={day}
              tabIndex={day === cursor ? 0 : -1}
              aria-label={formatDateKey(day, locale, { dateStyle: "full" })}
              aria-pressed={selected}
              aria-current={day === today ? "date" : undefined}
              disabled={day < min}
              ref={(node) => {
                if (node && focusDay.current === day) {
                  focusDay.current = null;
                  node.focus({ preventScroll: true });
                }
              }}
              onKeyDown={(e) => goDay(e, day)}
              onClick={() => onSelect(day)}
              {...applyStyles(styles.day)}
            >
              <span
                {...applyStyles(
                  styles.number,
                  span && day > from && day < to && styles.inside,
                  span && day === from && styles.start,
                  span && day === to && styles.end,
                )}
              >
                <span {...applyStyles(styles.digit, selected && styles.selected)}>
                  {dayOfMonth(day)}
                </span>
              </span>
              {day === today && !selected && <span {...applyStyles(styles.today)} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
