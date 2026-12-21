"use client";

import { DateRangePicker } from "@/shared/presentation/date-picker/date-range-picker.tsx";
import { CalendarDotsIcon } from "@phosphor-icons/react";
import { daysFromNow } from "@futrob/shared-kernel";
import { Button } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import type { AuditFilters } from "./audit-filters.tsx";
import { styles } from "./audit.styles.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

function utcDayString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatDayShort(day: string, locale: string): string {
  const parsed = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return day;
  return getDateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

/** The applied range as the trigger and its filter chip read it. */
export function auditDateSummary(filters: AuditFilters, locale: string, t: Translator): string {
  const fromDay = filters.from?.slice(0, 10);
  const toDay = filters.to?.slice(0, 10);
  if (!fromDay && !toDay) return t("audit.filter.dates");
  const today = utcDayString(new Date());
  if (fromDay === today && toDay === today) return t("picker.presetToday");
  if (fromDay === utcDayString(daysFromNow(-6)) && toDay === today) {
    return t("picker.presetLast7");
  }
  if (fromDay === utcDayString(daysFromNow(-29)) && toDay === today) {
    return t("picker.presetLast30");
  }
  if (fromDay && toDay) {
    return t("audit.filter.dateRangeSummary", {
      from: formatDayShort(fromDay, locale),
      to: formatDayShort(toDay, locale),
    });
  }
  if (fromDay) {
    return t("audit.filter.dateFromSummary", { from: formatDayShort(fromDay, locale) });
  }
  return t("audit.filter.dateToSummary", { to: formatDayShort(toDay!, locale) });
}

export function AuditDateFilter({
  filters,
  onApply,
}: {
  readonly filters: AuditFilters;
  readonly onApply: (filters: AuditFilters) => void;
}) {
  const { t, locale } = useI18n();
  const active = Boolean(filters.from || filters.to);
  return (
    <DateRangePicker
      title={t("audit.filter.dates")}
      align="start"
      variant="audit"
      value={{ from: filters.from?.slice(0, 10) ?? "", to: filters.to?.slice(0, 10) ?? "" }}
      onApply={({ from, to }) =>
        onApply({
          ...filters,
          from: from ? from + "T00:00:00.000Z" : undefined,
          to: to ? to + "T23:59:59.999Z" : undefined,
        })
      }
      trigger={
        <Button
          aria-label={t("audit.filter.dates")}
          className={active ? styles.dateTriggerActive : styles.dateTrigger}
          dense
          type="button"
          variant="outline"
        >
          <CalendarDotsIcon aria-hidden size={16} />
          <span>{auditDateSummary(filters, locale, t)}</span>
        </Button>
      }
    />
  );
}
