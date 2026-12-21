import { useState, type Ref } from "react";
import { CalendarBlankIcon, ClockIcon } from "@phosphor-icons/react";
import {
  Button,
  Input,
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
  applyStyles,
  type InputProps,
} from "@futrob/ui";
import { useI18n } from "../i18n/i18n-provider.tsx";
import { Calendar } from "./calendar.tsx";
import { formatDateKey, localZone, todayIn } from "./calendar-dates.ts";
import { TimeControl, validTime } from "./time-control.tsx";
import { styles } from "./date-picker.styles.ts";

type Kind = "date" | "time" | "datetime-local";
type Props = Pick<
  InputProps,
  "id" | "name" | "dense" | "required" | "disabled" | "aria-invalid" | "aria-describedby"
> & {
  ref?: Ref<HTMLInputElement>;
  type: Kind;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  min?: string;
  earliestDay?: string;
  timeZone?: string;
  matchTimes?: boolean;
};

export function DateField({
  label,
  min,
  earliestDay = min,
  type,
  timeZone,
  matchTimes = false,
  value,
  onValueChange,
  ref,
  ...props
}: Props) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const Icon = type === "time" ? ClockIcon : CalendarBlankIcon;
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [cursor, setCursor] = useState("");
  const [today, setToday] = useState("");
  function toggle(next: boolean) {
    if (next) {
      const now = todayIn(timeZone ?? localZone());
      const [date = "", clock = ""] = value.split("T");
      const start = type === "time" ? "" : date;
      setToday(now);
      setDay(start);
      setCursor(earliestDay && (start || now) < earliestDay ? earliestDay : start || now);
      setTime(type === "time" ? value : clock);
    }
    setOpen(next);
  }
  const withDate = type !== "time",
    withTime = type !== "date";
  const ready =
    (!withDate || (day && (!earliestDay || day >= earliestDay))) && (!withTime || validTime(time));
  const summary = day
    ? formatDateKey(day, locale, { weekday: "short", day: "numeric", month: "short" })
    : "";
  function apply(next: string) {
    onValueChange(next);
    setOpen(false);
  }
  return (
    <div {...applyStyles(styles.control)}>
      <Input
        {...props}
        ref={ref}
        min={min}
        type={type}
        className={styles.input}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && e.altKey) {
            e.preventDefault();
            toggle(true);
          }
        }}
        onClick={(event) => {
          if (window.matchMedia?.("(pointer: coarse)").matches) {
            event.preventDefault();
            toggle(true);
          }
        }}
      />
      <Popover mobileSheet open={open} onOpenChange={toggle}>
        <PopoverTrigger
          render={
            <Button
              dense={props.dense}
              disabled={props.disabled}
              className={styles.open}
              size="icon"
              type="button"
              variant="ghost"
              aria-label={t("picker.open", { label })}
            />
          }
        >
          <Icon aria-hidden size={18} />
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className={withDate && withTime ? styles.popup : styles.compact}
          bodyClassName={styles.body}
          footer={
            <div {...applyStyles(styles.actions)}>
              {!props.required && value ? (
                <Button type="button" dense variant="ghost" onClick={() => apply("")}>
                  {t("picker.clear")}
                </Button>
              ) : null}
              <span role="status" {...applyStyles(styles.hint)}>
                {[summary, validTime(time) ? time : ""].filter(Boolean).join(" · ")}
              </span>
              <div {...applyStyles(styles.buttons)}>
                <PopoverClose render={<Button dense type="button" variant="ghost" />}>
                  {t("common.cancel")}
                </PopoverClose>
                <Button
                  type="button"
                  dense
                  disabled={!ready}
                  onClick={() =>
                    apply(withDate && withTime ? day + "T" + time : withDate ? day : time)
                  }
                >
                  {t("picker.apply")}
                </Button>
              </div>
            </div>
          }
          header={{
            title: label,
            icon: <Icon aria-hidden size={18} />,
            closeLabel: t("common.close"),
          }}
        >
          <div {...applyStyles(withDate && withTime && styles.layout)}>
            {withDate && cursor && (
              <Calendar
                cursor={cursor}
                today={today}
                min={earliestDay}
                from={day}
                onMove={setCursor}
                onSelect={(next) => {
                  setDay(next);
                  setCursor(next);
                }}
              />
            )}
            {withTime && (
              <div {...applyStyles(withDate && styles.rail)}>
                <TimeControl
                  value={time}
                  onChange={setTime}
                  zone={timeZone ?? localZone()}
                  showSuggestions={matchTimes}
                />
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
