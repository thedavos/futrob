import { useId, useState, type ReactElement } from "react";
import { CalendarBlankIcon } from "@phosphor-icons/react";
import { MS_PER_DAY } from "@futrob/shared-kernel";
import {
  Button,
  Caption,
  Field,
  FieldLabel,
  Input,
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
  applyStyles,
} from "@futrob/ui";
import { useI18n } from "../i18n/i18n-provider.tsx";
import { Calendar } from "./calendar.tsx";
import { shiftDay, dateKeyInstant, localZone, todayIn } from "./calendar-dates.ts";
import { styles } from "./date-picker.styles.ts";

type Range = { from: string; to: string };
type Props = {
  value: Range;
  onApply: (next: Range) => void;
  trigger: ReactElement;
  title: string;
  variant?: "statistics" | "audit";
  align?: "start" | "end";
  isValid?: (range: Range) => boolean;
};
export function DateRangePicker({
  trigger,
  value,
  title,
  onApply,
  align = "end",
  variant = "statistics",
  isValid,
}: Props) {
  const { t } = useI18n();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState("");
  const [draft, setDraft] = useState(value);
  const [cursor, setCursor] = useState("");
  const [editing, setEditing] = useState<keyof Range | null>(null);
  const audit = variant === "audit";
  const { from, to } = draft;
  const invalid =
    !!(from && to && from > to) || (!audit && (!from || !to)) || isValid?.(draft) === false;
  const days =
    from && to && !invalid
      ? (dateKeyInstant(to).getTime() - dateKeyInstant(from).getTime()) / MS_PER_DAY + 1
      : 0;
  function toggle(next: boolean) {
    if (next) {
      const now = todayIn(audit ? "UTC" : localZone());
      setToday(now);
      setCursor(value.from || value.to || now);
      setDraft(value);
      setEditing(null);
    }
    setOpen(next);
  }
  function apply(range: Range) {
    onApply(range);
    setOpen(false);
  }
  function choose(day: string) {
    setCursor(day);
    if (!editing) {
      setDraft({ from: day, to: "" });
      setEditing("to");
    } else {
      const other = editing === "to" ? from : to;
      setDraft(
        other
          ? { from: day < other ? day : other, to: day > other ? day : other }
          : { ...draft, [editing]: day },
      );
      setEditing(null);
    }
  }
  function bound(key: keyof Range) {
    const name = id + key;
    return (
      <Field>
        <FieldLabel htmlFor={name}>
          {key === "from"
            ? t(audit ? "audit.filter.from" : "player.statistics.period.from")
            : t(audit ? "audit.filter.to" : "player.statistics.period.to")}
        </FieldLabel>
        <Input
          id={name}
          type="date"
          dense
          value={draft[key]}
          aria-invalid={invalid && !incomplete}
          aria-describedby={invalid ? id + "-error" : undefined}
          className={[styles.bound, editing === key && styles.active]}
          onFocus={() => {
            setEditing(key);
            if (draft[key]) setCursor(draft[key]);
          }}
          onClick={(e) => {
            e.preventDefault();
            setEditing(key);
          }}
          onChange={(e) => {
            const day = e.target.value;
            setDraft({ ...draft, [key]: day });
            if (day) setCursor(day);
          }}
        />
      </Field>
    );
  }
  const incomplete = !audit && !!from && !to;
  return (
    <Popover mobileSheet open={open} onOpenChange={toggle}>
      <PopoverTrigger render={trigger} />
      <PopoverContent
        align={align}
        className={styles.popup}
        bodyClassName={styles.body}
        footer={
          <div {...applyStyles(styles.actions)}>
            {invalid ? (
              <span
                id={id + "-error"}
                role={incomplete ? "status" : "alert"}
                {...applyStyles(incomplete ? styles.hint : styles.error)}
              >
                {incomplete
                  ? t("picker.chooseEnd")
                  : t(audit ? "audit.filter.rangeError" : "player.statistics.period.invalid")}
              </span>
            ) : days > 0 ? (
              <Caption role="status">{t("picker.days", { count: days })}</Caption>
            ) : null}
            {audit && (
              <Button
                dense
                type="button"
                variant="ghost"
                disabled={!from && !to && !value.from && !value.to}
                onClick={() => apply({ from: "", to: "" })}
              >
                {t("audit.filter.clearDates")}
              </Button>
            )}
            <div {...applyStyles(styles.buttons)}>
              <PopoverClose render={<Button type="button" dense variant="ghost" />}>
                {t("common.cancel")}
              </PopoverClose>
              <Button dense type="button" disabled={invalid} onClick={() => apply(draft)}>
                {t(audit ? "audit.filter.applyRange" : "picker.apply")}
              </Button>
            </div>
          </div>
        }
        header={{
          title,
          icon: <CalendarBlankIcon aria-hidden size={18} />,
          closeLabel: t("common.close"),
        }}
      >
        <div {...applyStyles(styles.layout)}>
          {cursor && (
            <Calendar
              cursor={cursor}
              onMove={setCursor}
              from={from}
              to={to}
              today={today}
              onSelect={choose}
            />
          )}
          <div {...applyStyles(styles.rail)}>
            <div {...applyStyles(styles.bounds)}>
              {bound("from")}
              {bound("to")}
            </div>
            <Caption>{t("picker.presets")}</Caption>
            <div {...applyStyles(styles.presets)}>
              {([1, 7, 30] as const).map((count) => {
                const start = today ? shiftDay(today, 1 - count) : "";
                const active = from === start && to === today;
                return (
                  <Button
                    key={count}
                    type="button"
                    dense
                    variant="secondary"
                    aria-pressed={active}
                    className={[styles.choice, styles.preset, active && styles.chosen]}
                    onClick={() => {
                      setDraft({ from: start, to: today });
                      setCursor(start);
                      setEditing(null);
                    }}
                  >
                    {t(
                      count === 1
                        ? "picker.presetToday"
                        : count === 7
                          ? "picker.presetLast7"
                          : "picker.presetLast30",
                    )}
                  </Button>
                );
              })}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
