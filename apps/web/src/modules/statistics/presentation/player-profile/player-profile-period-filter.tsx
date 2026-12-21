import { DateRangePicker } from "@/shared/presentation/date-picker/date-range-picker.tsx";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Button } from "@futrob/ui";
import { CalendarBlankIcon } from "@phosphor-icons/react";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  calendarRangeToInstantPeriod,
  parseCalendarDate,
  type PlayerStatisticsCalendarRange,
} from "./player-statistics-period.ts";

const styles = stylex.create({
  root: { width: "fit-content", maxWidth: "100%", flexShrink: 0 },
  trigger: {
    maxWidth: "100%",
    whiteSpace: "normal",
    fontSize: "var(--text-xs)",
    paddingInline: "0.625rem",
    flexShrink: 0,
  },
});

export function PlayerProfilePeriodFilter({
  dateFormat,
  label,
  onApply,
  range,
  t,
}: {
  readonly label?: string;
  readonly dateFormat: Intl.DateTimeFormat;
  readonly onApply: (next: PlayerStatisticsCalendarRange) => void;
  readonly range: PlayerStatisticsCalendarRange;
  readonly t: Translator;
}) {
  const from = parseCalendarDate(range.from);
  const to = parseCalendarDate(range.to);
  const periodFormat = getDateTimeFormat(dateFormat.resolvedOptions().locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const summary =
    from && to && from <= to
      ? periodFormat.formatRange(from, to)
      : t("player.statistics.period.summary", { from: range.from, to: range.to });

  return (
    <div {...applyStyles(styles.root)}>
      <DateRangePicker
        title={t("player.statistics.period.label")}
        value={range}
        onApply={onApply}
        isValid={(next) => !!calendarRangeToInstantPeriod(next)}
        trigger={
          <Button
            type="button"
            dense
            variant="outline"
            className={styles.trigger}
            aria-label={label ?? t("player.statistics.period.label")}
          >
            <CalendarBlankIcon aria-hidden data-icon="inline-start" size={16} />
            {label ?? summary}
          </Button>
        }
      />
    </div>
  );
}
